#!/usr/bin/env bash
# Empaqueta SOLO el código del modelo (sin app, backend, docs ni notebooks) y lo sube
# a Blob para el job de reentrenamiento. Correrlo cada vez que cambie el pipeline.
#
#   bash scripts/azure/publicar_pipeline.sh
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
source "$RAIZ/scripts/azure/.estado-infra"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$TMP/p/scripts/azure" "$TMP/p/src" "$TMP/p/data/vehicles" "$TMP/p/.dvc"
cd "$RAIZ"
cp src/__init__.py "$TMP/p/src/"
rsync -a --exclude '__pycache__' src/model src/pipeline "$TMP/p/src/"
cp scripts/sync_dagshub_model.py scripts/train_new_models.py "$TMP/p/scripts/"
cp scripts/azure/job_reentreno.py scripts/azure/__init__.py "$TMP/p/scripts/azure/"
cp requirements-job.txt "$TMP/p/"
cp data/vehicles/vehicles_clean.csv.dvc "$TMP/p/data/vehicles/"
# Sin git dentro del job: DVC trabaja con no_scm (solo en el paquete, no en el repo)
sed 's/^\[core\]$/[core]\n    no_scm = true/' .dvc/config > "$TMP/p/.dvc/config"
grep -q 'no_scm = true' "$TMP/p/.dvc/config"

PAQUETE="$TMP/valorauto-pipeline.tar.gz"
COPYFILE_DISABLE=1 tar --no-xattrs -czf "$PAQUETE" -C "$TMP/p" .
echo "Paquete: $(du -h "$PAQUETE" | cut -f1) | $(tar -tzf "$PAQUETE" | grep -vc '/$') archivos"

for archivo in "$PAQUETE" "$RAIZ/scripts/azure/job_reentreno.py"; do
  az storage blob upload --account-name "$CUENTA_STORAGE" --auth-mode login -c pipeline \
    -n "$(basename "$archivo")" -f "$archivo" --overwrite -o none
done
az storage blob list --account-name "$CUENTA_STORAGE" --auth-mode login -c pipeline \
  --query "[].{nombre:name, bytes:properties.contentLength, fecha:properties.lastModified}" -o table
