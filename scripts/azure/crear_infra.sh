#!/usr/bin/env bash
# Crea (o completa) la infraestructura de ValorAuto en Azure. Idempotente: lo que ya
# existe se deja como está. Ver docs/adr/0014-azure-reentreno-y-api-precios.md.
#
#   bash scripts/azure/crear_infra.sh
#
# Requiere `az login` con MFA vigente. Lee del .env de la raíz las credenciales de
# DagsHub (MLFLOW_TRACKING_*) y las guarda como secretos del job; nunca las imprime.
# Escribe los nombres generados en scripts/azure/.estado-infra (no se versiona).
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
ESTADO="$RAIZ/scripts/azure/.estado-infra"
RG=rg-valorauto
UBICACION=westus
ETIQUETAS="proyecto=valorauto"
LOGS=log-valorauto
ENTORNO=cae-valorauto
JOB=job-reentreno
FUNCION=func-valorauto-precios
GRUPO_ACCION=ag-valorauto
CORREO=marvin.mollo@ucb.edu.bo

valor_env() { grep -E "^$1=" "$RAIZ/.env" | head -1 | cut -d= -f2-; }
paso() { printf '\n== %s\n' "$1"; }

[[ -f "$ESTADO" ]] && source "$ESTADO"
CUENTA_STORAGE="${CUENTA_STORAGE:-stvalorauto$(openssl rand -hex 3)}"

DAGSHUB_USER="$(valor_env MLFLOW_TRACKING_USERNAME)"
DAGSHUB_TOKEN="$(valor_env MLFLOW_TRACKING_PASSWORD)"
MLFLOW_URI="$(valor_env MLFLOW_TRACKING_URI)"
[[ -n "$DAGSHUB_USER" && -n "$DAGSHUB_TOKEN" && -n "$MLFLOW_URI" ]] || {
  echo "Faltan MLFLOW_TRACKING_URI/USERNAME/PASSWORD en el .env de la raíz" >&2; exit 1; }

paso "Grupo de recursos $RG ($UBICACION)"
az group create -n "$RG" -l "$UBICACION" --tags $ETIQUETAS -o none

paso "Storage $CUENTA_STORAGE (Blob, LRS, sin acceso público)"
if ! az storage account show -g "$RG" -n "$CUENTA_STORAGE" -o none 2>/dev/null; then
  az storage account create -g "$RG" -n "$CUENTA_STORAGE" -l "$UBICACION" --sku Standard_LRS \
    --kind StorageV2 --allow-blob-public-access false --min-tls-version TLS1_2 --tags $ETIQUETAS -o none
fi
printf 'CUENTA_STORAGE=%s\n' "$CUENTA_STORAGE" > "$ESTADO"
ID_STORAGE="$(az storage account show -g "$RG" -n "$CUENTA_STORAGE" --query id -o tsv)"

# El usuario que corre los scripts sube el pipeline con --auth-mode login
YO="$(az ad signed-in-user show --query id -o tsv)"
az role assignment create --assignee-object-id "$YO" --assignee-principal-type User \
  --role "Storage Blob Data Contributor" --scope "$ID_STORAGE" -o none 2>/dev/null || true
for c in precalc pipeline; do
  az storage container create --account-name "$CUENTA_STORAGE" -n "$c" --auth-mode login -o none 2>/dev/null \
    || az storage container create --account-name "$CUENTA_STORAGE" -n "$c" --auth-mode key -o none
done

paso "Log Analytics $LOGS"
az monitor log-analytics workspace show -g "$RG" -n "$LOGS" -o none 2>/dev/null \
  || az monitor log-analytics workspace create -g "$RG" -n "$LOGS" -l "$UBICACION" --retention-time 30 --tags $ETIQUETAS -o none
ID_LOGS_CLIENTE="$(az monitor log-analytics workspace show -g "$RG" -n "$LOGS" --query customerId -o tsv)"
ID_LOGS="$(az monitor log-analytics workspace show -g "$RG" -n "$LOGS" --query id -o tsv)"

paso "Entorno de Container Apps $ENTORNO (ConsumptionOnly: los entornos \"express\" no admiten jobs)"
if ! az containerapp env show -g "$RG" -n "$ENTORNO" -o none 2>/dev/null; then
  CLAVE_LOGS="$(az monitor log-analytics workspace get-shared-keys -g "$RG" -n "$LOGS" --query primarySharedKey -o tsv)"
  az containerapp env create -g "$RG" -n "$ENTORNO" -l "$UBICACION" \
    --logs-workspace-id "$ID_LOGS_CLIENTE" --logs-workspace-key "$CLAVE_LOGS" \
    --environment-mode ConsumptionOnly --tags $ETIQUETAS -o none
fi

paso "Job $JOB (cron 0 7 * * * UTC = 3:00 AM Bolivia)"
# Arranque: con la identidad administrada baja pipeline/job_reentreno.py de Blob y lo ejecuta.
ARRANQUE="import os,json,urllib.request as u
t=json.load(u.urlopen(u.Request(os.environ['IDENTITY_ENDPOINT']+'?resource=https%3A%2F%2Fstorage.azure.com%2F&api-version=2019-08-01',headers={'X-IDENTITY-HEADER':os.environ['IDENTITY_HEADER']})))['access_token']
open('/tmp/job.py','wb').write(u.urlopen(u.Request('https://'+os.environ['AZURE_STORAGE_ACCOUNT']+'.blob.core.windows.net/pipeline/job_reentreno.py',headers={'Authorization':'Bearer '+t,'x-ms-version':'2021-08-06'})).read())"
if ! az containerapp job show -g "$RG" -n "$JOB" -o none 2>/dev/null; then
  # Se crea desde una especificación (JSON es YAML válido): `--args "-c"` lo toma az como opción.
  # El archivo lleva los secretos: permisos 600 y se borra al salir.
  SPEC="$(mktemp)"; chmod 600 "$SPEC"; trap 'rm -f "$SPEC"' EXIT
  ID_ENTORNO="$(az containerapp env show -g "$RG" -n "$ENTORNO" --query id -o tsv)"
  ARRANQUE="$ARRANQUE" ID_ENTORNO="$ID_ENTORNO" UBICACION="$UBICACION" CUENTA_STORAGE="$CUENTA_STORAGE" \
  DAGSHUB_USER="$DAGSHUB_USER" DAGSHUB_TOKEN="$DAGSHUB_TOKEN" MLFLOW_URI="$MLFLOW_URI" \
  python3 - "$SPEC" <<'PY'
import json, os, sys
e = os.environ
ref = lambda nombre, secreto: {"name": nombre, "secretRef": secreto}
spec = {
    "location": e["UBICACION"],
    "identity": {"type": "SystemAssigned"},
    "tags": {"proyecto": "valorauto"},
    "properties": {
        "environmentId": e["ID_ENTORNO"],
        "configuration": {
            "triggerType": "Schedule",
            "replicaTimeout": 3600,
            "replicaRetryLimit": 0,
            "scheduleTriggerConfig": {"cronExpression": "0 7 * * *", "parallelism": 1, "replicaCompletionCount": 1},
            "secrets": [
                {"name": "dagshub-usuario", "value": e["DAGSHUB_USER"]},
                {"name": "dagshub-token", "value": e["DAGSHUB_TOKEN"]},
            ],
        },
        "template": {"containers": [{
            "name": "reentreno",
            "image": "python:3.10-slim",
            "command": ["/bin/sh", "-c", f'python -c "{e["ARRANQUE"]}" && python /tmp/job.py'],
            "resources": {"cpu": 2, "memory": "4Gi"},
            "env": [
                {"name": "AZURE_STORAGE_ACCOUNT", "value": e["CUENTA_STORAGE"]},
                {"name": "MLFLOW_TRACKING_URI", "value": e["MLFLOW_URI"]},
                {"name": "PYTHONUNBUFFERED", "value": "1"},
                ref("DAGSHUB_USER", "dagshub-usuario"), ref("DAGSHUB_TOKEN", "dagshub-token"),
                ref("MLFLOW_TRACKING_USERNAME", "dagshub-usuario"), ref("MLFLOW_TRACKING_PASSWORD", "dagshub-token"),
            ],
        }]},
    },
}
open(sys.argv[1], "w").write(json.dumps(spec))
PY
  az containerapp job create -g "$RG" -n "$JOB" --yaml "$SPEC" -o none
  rm -f "$SPEC"
else
  az containerapp job secret set -g "$RG" -n "$JOB" \
    --secrets dagshub-usuario="$DAGSHUB_USER" dagshub-token="$DAGSHUB_TOKEN" -o none
fi
ID_JOB="$(az containerapp job show -g "$RG" -n "$JOB" --query identity.principalId -o tsv)"
az role assignment create --assignee-object-id "$ID_JOB" --assignee-principal-type ServicePrincipal \
  --role "Storage Blob Data Contributor" --scope "$ID_STORAGE" -o none 2>/dev/null || true

paso "Function App $FUNCION (Flex Consumption, Node 22)"
if ! az functionapp show -g "$RG" -n "$FUNCION" -o none 2>/dev/null; then
  az functionapp create -g "$RG" -n "$FUNCION" --storage-account "$CUENTA_STORAGE" \
    --flexconsumption-location "$UBICACION" --runtime node --runtime-version 22 \
    --instance-memory 2048 --tags $ETIQUETAS -o none
fi
az functionapp identity assign -g "$RG" -n "$FUNCION" -o none
ID_FUNC="$(az functionapp identity show -g "$RG" -n "$FUNCION" --query principalId -o tsv)"
az role assignment create --assignee-object-id "$ID_FUNC" --assignee-principal-type ServicePrincipal \
  --role "Storage Blob Data Reader" --scope "$ID_STORAGE" -o none 2>/dev/null || true
az functionapp config appsettings set -g "$RG" -n "$FUNCION" -o none --settings \
  AZURE_STORAGE_ACCOUNT="$CUENTA_STORAGE" DB_PATH=/tmp/precalc.db LOG_LEVEL=info NODE_ENV=production
URL_FUNCION="https://$(az functionapp show -g "$RG" -n "$FUNCION" --query properties.defaultHostName -o tsv)"
printf 'URL_FUNCION=%s\n' "$URL_FUNCION" >> "$ESTADO"

paso "Alertas por correo ($CORREO)"
az monitor action-group show -g "$RG" -n "$GRUPO_ACCION" -o none 2>/dev/null \
  || az monitor action-group create -g "$RG" -n "$GRUPO_ACCION" --short-name valorauto \
       --action email correo-equipo "$CORREO" --tags $ETIQUETAS -o none
ID_GRUPO="$(az monitor action-group show -g "$RG" -n "$GRUPO_ACCION" --query id -o tsv)"
if ! az monitor scheduled-query show -g "$RG" -n alerta-reentreno-fallo -o none 2>/dev/null; then
  az monitor scheduled-query create -g "$RG" -n alerta-reentreno-fallo -l "$UBICACION" --scopes "$ID_LOGS" \
    --description "El job de reentrenamiento de ValorAuto terminó con FALLO" \
    --condition "count 'Fallos' > 0" \
    --condition-query Fallos="ContainerAppConsoleLogs_CL | where Log_s has '[reentreno] FALLO'" \
    --evaluation-frequency 1h --window-size 1h --severity 1 --action-groups "$ID_GRUPO" --tags $ETIQUETAS -o none
fi
if ! az monitor scheduled-query show -g "$RG" -n alerta-reentreno-no-corrio -o none 2>/dev/null; then
  az monitor scheduled-query create -g "$RG" -n alerta-reentreno-no-corrio -l "$UBICACION" --scopes "$ID_LOGS" \
    --description "El job de reentrenamiento de ValorAuto no terminó en las últimas 26 h" \
    --condition "count 'Fines' < 1" \
    --condition-query Fines="ContainerAppConsoleLogs_CL | where TimeGenerated > ago(26h) and Log_s has '[reentreno] FIN'" \
    --evaluation-frequency 1h --window-size 2d --severity 2 --action-groups "$ID_GRUPO" --tags $ETIQUETAS -o none
fi

paso "Listo"
cat "$ESTADO"
az resource list -g "$RG" --query "[].{nombre:name, tipo:type}" -o table
