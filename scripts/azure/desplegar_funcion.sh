#!/usr/bin/env bash
# Publica la API de precios (src/precios-func) en la Function App de Azure.
# Copia la búsqueda del backend (sqlite.service.js y lo que importa) a compartido/,
# arma un zip sin node_modules y Azure instala las dependencias en Linux (build remoto).
#
#   bash scripts/azure/desplegar_funcion.sh
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
source "$RAIZ/scripts/azure/.estado-infra"
FUNC_DIR="$RAIZ/src/precios-func"
API="$RAIZ/src/api"

rm -rf "$FUNC_DIR/compartido"
mkdir -p "$FUNC_DIR/compartido/services" "$FUNC_DIR/compartido/utils" "$FUNC_DIR/compartido/config"
cp "$API/services/sqlite.service.js" "$FUNC_DIR/compartido/services/"
cp "$API/utils/normalizer.js" "$API/utils/logger.js" "$FUNC_DIR/compartido/utils/"
cp "$API/config/config.js" "$FUNC_DIR/compartido/config/"

ZIP="$(mktemp -d)/precios-func.zip"
(cd "$FUNC_DIR" && zip -qr "$ZIP" host.json package.json src compartido -x '*.DS_Store')
echo "Paquete: $(du -h "$ZIP" | cut -f1)"

az functionapp deployment source config-zip -g rg-valorauto -n func-valorauto-precios \
  --src "$ZIP" --build-remote true -o none
az functionapp function list -g rg-valorauto -n func-valorauto-precios --query "[].name" -o tsv
echo "URL: $URL_FUNCION/api/precio?marca=toyota&modelo=corolla&anio=2015&km=85000"
