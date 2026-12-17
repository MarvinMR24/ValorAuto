# scripts/

## `nightly_retrain.py` — job nocturno con chequeo de cambios (Opción B)

En vez de reentrenar a ciegas cada noche, compara el hash del dataset
(`data/vehicles/vehicles_clean.csv.dvc`) contra el último con el que se
reentrenó, y solo corre los 3 notebooks (`01_eda` → `02_entrenamiento` →
`03_precalculo`) si hubo un cambio real subido a DagsHub. Ver ADR-0003 y
el docstring del script para el detalle completo.

```bash
python3 scripts/nightly_retrain.py
```

### Dónde corre de verdad: Azure (HU #15)

La corrida nocturna está desplegada en Azure como Container Apps Job
`job-reentreno` (cron `0 7 * * *` = 03:00 hora de Bolivia), con la misma
lógica de chequeo de cambios pero portada a `scripts/azure/job_reentreno.py`.
El estado (último hash entrenado) vive en Blob (`precalc/estado.json`), no en
`scripts/.last_dataset_hash`. Ver ADR-0014.

Medido el 2026-12-16:
- con cambios: 3 min 13 s, y deja ValorAuto_Model v5 en Production y 80.520 filas;
- sin cambios: 35 s.

Si falla o no corre en 26 h, llega una alerta por correo.

Correr el script local sigue sirviendo para probar en una máquina del equipo.
Con cron, sería:

```bash
0 3 * * * cd /ruta/absoluta/al/repo && /usr/bin/python3 scripts/nightly_retrain.py >> scripts/nightly_retrain.log 2>&1
```

## `azure/` — despliegue en Azure

| Script | Qué hace |
|---|---|
| `azure/crear_infra.sh` | Crea o repara (idempotente) todo `rg-valorauto` en West US: Storage, Log Analytics, entorno y job de Container Apps, Function App, alertas. Lee las credenciales de DagsHub del `.env`. |
| `azure/publicar_pipeline.sh` | Empaqueta solo el código del modelo (`src/model`, `src/pipeline`, scripts de entrenamiento, config de DVC) y lo sube a Blob. Correrlo después de cambiar ese código. |
| `azure/desplegar_api.sh` | Empaqueta el backend Express (`src/api`, con dependencias de Linux) en Blob y lo publica en la Container App `ca-valorauto-api`. Correrlo después de cambiar el backend. Imprime la URL para `app/.env`. |
| `azure/desplegar_funcion.sh` | Despliega la API de precios (`src/precios-func`) a `func-valorauto-precios`. |
| `azure/job_reentreno.py` | Lo que corre el job cada noche (pruebas: `tests/test_job_reentreno.py`). |

Correr una vez a mano: `az containerapp job start -g rg-valorauto -n job-reentreno`.

`scripts/.last_dataset_hash` y `scripts/nightly_retrain.log` son estado
local generado por el script — están en `.gitignore`, no se versionan.
