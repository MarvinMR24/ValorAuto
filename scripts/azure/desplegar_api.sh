#!/usr/bin/env bash
# Despliega el backend Express (src/api) en Azure Container Apps, sin registro de imágenes.
# Ver docs/adr/0015-backend-express-en-azure.md.
#
#   bash scripts/azure/desplegar_api.sh
#
# 1. Arma un paquete de src/api con sus dependencias de producción ya instaladas para
#    Linux (en el contenedor oven/bun, el mismo que usa la app) y lo sube a Blob
#    (despliegue/api.tar.gz).
# 2. Crea la Container App la primera vez, o publica una revisión nueva las siguientes.
#    Al arrancar, el contenedor baja el paquete con su identidad administrada y lo corre.
#
# Requiere `az login`, haber corrido crear_infra.sh y desplegar_funcion.sh, y Docker.
# Lee META_API_KEY y SUPABASE_URL del .env de la raíz y la clave de la API de precios
# de Azure; las guarda como secretos de la app y nunca las imprime.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
ESTADO="$RAIZ/scripts/azure/.estado-infra"
RG=rg-valorauto
UBICACION=westus
ENTORNO=cae-valorauto
APP=ca-valorauto-api
FUNCION=func-valorauto-precios
IMAGEN=oven/bun:1.4.4

valor_env() { grep -E "^$1=" "$RAIZ/.env" | head -1 | cut -d= -f2- | tr -d '"'; }
paso() { printf '\n== %s\n' "$1"; }

[[ -f "$ESTADO" ]] || { echo "Falta $ESTADO: correr antes scripts/azure/crear_infra.sh" >&2; exit 1; }
source "$ESTADO"
META_API_KEY="$(valor_env META_API_KEY)"
SUPABASE_URL="$(valor_env SUPABASE_URL)"
[[ -n "$META_API_KEY" && -n "$SUPABASE_URL" ]] || { echo "Faltan META_API_KEY o SUPABASE_URL en el .env" >&2; exit 1; }
PRECIOS_API_KEY="$(az functionapp keys list -g "$RG" -n "$FUNCION" --query functionKeys.default -o tsv)"
PRECIOS_API_URL="https://$(az functionapp show -g "$RG" -n "$FUNCION" --query properties.defaultHostName -o tsv)"

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

paso "Paquete de src/api (dependencias de producción para linux/amd64)"
rsync -a --exclude node_modules --exclude test --exclude tests --exclude '.env*' --exclude '*.db' \
  --exclude .DS_Store "$RAIZ/src/api/" "$TMP/api/"
docker run --rm --platform linux/amd64 -v "$TMP/api":/app -w /app "$IMAGEN" \
  bun install --production --frozen-lockfile --ignore-scripts >/dev/null
COPYFILE_DISABLE=1 tar --no-xattrs -czf "$TMP/api.tar.gz" -C "$TMP/api" .
du -h "$TMP/api.tar.gz" | cut -f1

paso "Subir a Blob despliegue/api.tar.gz"
az storage container create --account-name "$CUENTA_STORAGE" -n despliegue --auth-mode login -o none
az storage blob upload --account-name "$CUENTA_STORAGE" -c despliegue -n api.tar.gz \
  -f "$TMP/api.tar.gz" --overwrite --auth-mode login -o none

# Arranque: con la identidad administrada baja el paquete de Blob, lo descomprime y lo corre.
# Va entre comillas dobles de sh: sin $, sin comillas dobles y sin backticks.
ARRANQUE="(async()=>{const e=process.env;const t=(await (await fetch(e.IDENTITY_ENDPOINT+'?resource=https%3A%2F%2Fstorage.azure.com%2F&api-version=2019-08-01',{headers:{'X-IDENTITY-HEADER':e.IDENTITY_HEADER}})).json()).access_token;const r=await fetch('https://'+e.AZURE_STORAGE_ACCOUNT+'.blob.core.windows.net/despliegue/api.tar.gz',{headers:{Authorization:'Bearer '+t,'x-ms-version':'2021-08-06'}});if(!r.ok)throw new Error('blob '+r.status);await Bun.write('/tmp/api.tar.gz',r)})().catch(x=>{console.error('[arranque] '+x.message);process.exit(1)})"

paso "Container App $APP"
SPEC="$TMP/spec.json"; ( umask 077; : > "$SPEC" )
ID_ENTORNO="$(az containerapp env show -g "$RG" -n "$ENTORNO" --query id -o tsv)"
ARRANQUE="$ARRANQUE" ID_ENTORNO="$ID_ENTORNO" UBICACION="$UBICACION" CUENTA_STORAGE="$CUENTA_STORAGE" \
IMAGEN="$IMAGEN" META_API_KEY="$META_API_KEY" SUPABASE_URL="$SUPABASE_URL" \
PRECIOS_API_KEY="$PRECIOS_API_KEY" PRECIOS_API_URL="$PRECIOS_API_URL" DESPLIEGUE="$(date -u +%Y%m%dT%H%M%SZ)" \
python3 - "$SPEC" <<'PY'
import json, os, sys
e = os.environ
valor = lambda n, v: {"name": n, "value": v}
spec = {
    "location": e["UBICACION"],
    "identity": {"type": "SystemAssigned"},
    "tags": {"proyecto": "valorauto"},
    "properties": {
        "environmentId": e["ID_ENTORNO"],
        "configuration": {
            "ingress": {"external": True, "targetPort": 3000, "transport": "auto", "allowInsecure": False},
            "secrets": [
                {"name": "meta-api-key", "value": e["META_API_KEY"]},
                {"name": "precios-api-key", "value": e["PRECIOS_API_KEY"]},
            ],
        },
        "template": {
            "containers": [{
                "name": "api",
                "image": e["IMAGEN"],
                "command": ["/bin/sh", "-c",
                            f'bun -e "{e["ARRANQUE"]}" && mkdir -p /srv/api && tar xzf /tmp/api.tar.gz -C /srv/api'
                            ' && cd /srv/api && exec bun index.js'],
                "resources": {"cpu": 0.5, "memory": "1Gi"},
                "env": [
                    valor("AZURE_STORAGE_ACCOUNT", e["CUENTA_STORAGE"]),
                    valor("NODE_ENV", "production"),
                    valor("PORT", "3000"),
                    valor("TRUST_PROXY", "1"),
                    valor("AUTH_REQUIRED", "true"),
                    valor("SUPABASE_URL", e["SUPABASE_URL"]),
                    valor("PRECIOS_API_URL", e["PRECIOS_API_URL"]),
                    {"name": "PRECIOS_API_KEY", "secretRef": "precios-api-key"},
                    {"name": "META_API_KEY", "secretRef": "meta-api-key"},
                    # Cambia en cada despliegue: fuerza una revisión nueva que baja el paquete nuevo
                    valor("DESPLIEGUE", e["DESPLIEGUE"]),
                ],
            }],
            "scale": {"minReplicas": 0, "maxReplicas": 2,
                      "rules": [{"name": "http", "http": {"metadata": {"concurrentRequests": "20"}}}]},
        },
    },
}
open(sys.argv[1], "w").write(json.dumps(spec))
PY
NUEVA=false
if ! az containerapp show -g "$RG" -n "$APP" -o none 2>/dev/null; then
  az containerapp create -g "$RG" -n "$APP" --yaml "$SPEC" -o none
  NUEVA=true
else
  az containerapp update -g "$RG" -n "$APP" --yaml "$SPEC" -o none
fi
rm -f "$SPEC"

ID_APP="$(az containerapp show -g "$RG" -n "$APP" --query identity.principalId -o tsv)"
ID_STORAGE="$(az storage account show -g "$RG" -n "$CUENTA_STORAGE" --query id -o tsv)"
az role assignment create --assignee-object-id "$ID_APP" --assignee-principal-type ServicePrincipal \
  --role "Storage Blob Data Reader" --scope "$ID_STORAGE" -o none 2>/dev/null || true
if $NUEVA; then
  # La primera revisión arrancó antes de tener el permiso de lectura: se reinicia cuando se propaga.
  echo "Esperando que se propague el permiso de lectura (~1 min)…"; sleep 60
  REV="$(az containerapp show -g "$RG" -n "$APP" --query properties.latestRevisionName -o tsv)"
  az containerapp revision restart -g "$RG" -n "$APP" --revision "$REV" -o none
fi

URL_API="https://$(az containerapp show -g "$RG" -n "$APP" --query properties.configuration.ingress.fqdn -o tsv)"
grep -v '^URL_API=' "$ESTADO" > "$TMP/estado" || true
echo "URL_API=$URL_API" >> "$TMP/estado"; cp "$TMP/estado" "$ESTADO"

paso "Probando $URL_API/health"
for _ in $(seq 1 30); do
  if curl -sf "$URL_API/health" -o "$TMP/salud.json"; then
    python3 -c "import json,sys;d=json.load(open(sys.argv[1]));print('estado:',d['status'],'| precios:',d['database']['fuente'],d['database'].get('totalCombinations'),'| login:',d['auth']['required'])" "$TMP/salud.json"
    echo; echo "En app/.env:  EXPO_PUBLIC_API_URL=$URL_API"
    exit 0
  fi
  sleep 10
done
echo "El API no respondió en 5 min: az containerapp logs show -g $RG -n $APP --type console" >&2
exit 1
