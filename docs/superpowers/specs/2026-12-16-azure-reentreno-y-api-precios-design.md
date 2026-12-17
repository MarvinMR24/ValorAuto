# Diseño: reentrenamiento nocturno y API de precios en Azure

**Fecha:** 2026-12-16 · **Estado:** propuesta, pendiente de aprobación

## Por qué

El Product Goal y la HU #15 exigen que el precálculo corra solo, todos los días a las **3:00 AM (hora de Bolivia)**, sin intervención manual y con log de ejecución. Hoy `scripts/nightly_retrain.py` existe, pero nadie lo agenda: no hay un servidor 24/7 (ver `scripts/README.md` y el riesgo R6). Además, `precalc.db` vive en una laptop y el API lo lee del disco.

## Objetivos

- Job en la nube a las 3:00 AM de Bolivia (07:00 UTC, porque Bolivia no tiene horario de verano) que **solo reentrena si cambió el dataset** en DagsHub.
- Cuando reentrena: registra el modelo en MLflow (DagsHub), genera `precalc.db` y lo publica en la nube.
- Un API en la nube que consulta `precalc.db` por auto (precio y catálogo), con consumo mínimo.
- Log de cada ejecución y aviso por correo si el job falla (cierra R6).

## Lo que no entra

- El backend Express (Meta, login, revisión, Bs) y la app **no se despliegan**: siguen como hoy. Express pasa a pedir el precio y el catálogo al API de la nube cuando se configura `PRECIOS_API_URL`; sin esa variable sigue leyendo el `precalc.db` local (desarrollo y tests).
- Sin Airflow ni orquestadores: un solo job con cron.

## Qué sería un fracaso aunque "funcione"

- El job falla de noche y nadie se entera (R6).
- El API sirve una base a medio escribir: la publicación debe ser atómica.
- Una cuenta de estudiante que se queda sin crédito por un recurso caro olvidado prendido.

## Restricciones

- Suscripción **Azure for Students** (tenant UCB). La política solo permite 5 regiones: West US, México Central, France Central, South Africa North, Chile Central.
- Las escrituras en Azure piden MFA reciente: antes de crear recursos hay que hacer `az login`.
- Sin secretos en el código ni en imágenes: las credenciales de DagsHub van como secretos del job.

## Enfoques considerados

| Enfoque | Qué tiene | Por qué sí / no |
|---|---|---|
| **A. Container Apps Job + Function + Blob** (elegido por el usuario) | Job con cron para entrenar, Azure Function (Flex Consumption) para el API, Blob para `precalc.db` | Sin límite de tiempo para entrenar; todo escala a cero; casi todo cae en la capa gratuita |
| B. Solo Functions (timer + HTTP) | Lo más parecido a Lambda + EventBridge | Entrenar con xgboost, mlflow y dvc dentro de una Function arriesga timeouts y falta de memoria: falla silenciosa (R6) |
| C. AWS (Lambda + EventBridge + Fargate) | Equivalente de A | Cuenta nueva con tarjeta; ya hay crédito en Azure |

## Región: West US

Precios de lista (API pública de precios de Azure, 2026-12-16):

| | West US | México Central | France Central | South Africa N. | Chile Central |
|---|---|---|---|---|---|
| Container Apps, vCPU-s | **0,000024** | 0,000026 | 0,000024 | 0,000024 | 0,000034 |
| Container Apps, GiB-s | **0,000003** | 0,000003 | 0,000003 | 0,000003 | 0,000004 |
| Blob Hot LRS, GB/mes | 0,0208 | 0,0229 | **0,0192** | 0,0219 | 0,0258 |
| Functions Flex Consumption | sí | sí | sí | sí | **no** |

West US empata en el precio más bajo de cómputo, tiene todos los servicios y es la de menor latencia hacia Bolivia entre las baratas. La diferencia de Blob con Francia es de centavos por año, para un archivo de 11 MB.

## Arquitectura

Grupo de recursos nuevo **`rg-valorauto`** en `westus`:

| Recurso | Para qué | Costo estimado |
|---|---|---|
| Storage account (Blob, LRS) | Contenedor `precalc` con `precalc.db`, `precalc.json` (versión, fecha, filas, hash del dataset) y el estado del job; también lo usa la Function para su despliegue | centavos/mes |
| Log Analytics workspace | Logs del job y de la Function | dentro de los 5 GB gratis/mes |
| Container Apps environment (consumo) | Donde corre el job | US$0 en reposo |
| Container Apps **Job** `job-reentreno`, cron `0 7 * * *` | Reentrenamiento condicional | Corrida sin cambios: segundos. Con cambios (4 vCPU, 8 GiB, ~15 min): unos US$0,11. Dentro de la capa gratuita (180.000 vCPU-s/mes) |
| Function App (Flex Consumption, Node 22) `func-valorauto-precios` | API de precios | Capa gratuita: 100.000 GB-s y 250.000 ejecuciones/mes |
| Dos alertas de consulta de logs (falló / no corrió en 26 h) + grupo de acción (correo a marvin.mollo@ucb.edu.bo) | Aviso si el job falla o no corre | ~US$1/mes |

**Sin GitHub y sin registro de imágenes** (decisión del usuario: no subir todo el repo, solo lo del modelo; y no pagar los ~US$5/mes de ACR):

- **Código del pipeline:** se empaqueta solo lo del modelo y se sube a Blob como `pipeline/valorauto-pipeline.tar.gz`. Incluye `src/model`, `src/pipeline`, los scripts de entrenamiento, `requirements.txt` y la config de DVC. No van la app, el backend, los docs ni los notebooks.
- **Publicar una versión nueva del pipeline:** un script local (`scripts/azure/publicar_pipeline.sh`) arma el paquete y lo sube.
- **Imagen del job:** la pública `python:3.10-slim`. Las dependencias de ML se instalan solo cuando hay que entrenar; una corrida sin cambios usa solo la biblioteca estándar de Python.
- **Cómo detecta cambios en los datos:** lee el puntero `data/vehicles/vehicles_clean.csv.dvc` del repo de datos en DagsHub (`SNARF3/ValorAutoData`, rama `main`) con el token de DagsHub. Ese repo es donde el equipo sube las versiones nuevas del dataset; no depende de GitHub.

### Job de reentrenamiento (cada día a las 07:00 UTC)

1. Lee el puntero del dataset en DagsHub (solo biblioteca estándar).
2. Compara su md5 con el último hash guardado en Blob. El estado vive en Blob porque el contenedor no recuerda nada entre corridas.
3. **Sin cambios:** registra "sin cambios" y termina.
4. **Con cambios:**
   - baja el paquete del pipeline desde Blob, instala dependencias y hace `dvc pull` (credenciales de DagsHub como secretos);
   - corre el mismo entrenamiento que hoy usa el equipo (`scripts/sync_dagshub_model.py`): entrena, registra en MLflow (DagsHub) como Production y genera `precalc.db`;
   - valida la base (tabla y filas > 0);
   - la sube como `precalc.db` nuevo junto con `precalc.json`, y recién entonces guarda el hash nuevo.
5. Cualquier error termina con código distinto de 0: la ejecución queda como fallida y salta la alerta de correo.

`scripts/nightly_retrain.py` se adapta a esto, con el estado en Blob y la publicación en Blob, y conserva el modo local para correrlo a mano.

### API de precios (Azure Function, HTTP)

- `GET /api/precio?marca&modelo&anio&km[&tipo]`: la misma búsqueda que hoy hace `sqlite.service.js` (modelo, luego marca + año + tipo, luego marca + año).
- `GET /api/catalogo`: marcas, modelos y rango de años.
- `GET /api/salud`: versión y fecha de la base que se está sirviendo.
- **Cómo lee la base:** en el arranque en frío descarga `precalc.db` de Blob a `/tmp`. En cada pedido, a lo sumo una vez por minuto, revisa el ETag del blob y, si hay una versión nueva, la baja y la cambia. Con eso no hace falta reiniciar tras un reentrenamiento, cosa que hoy sí hace falta.
- **Acceso:** la Function lee Blob con identidad administrada, sin claves en el código. El endpoint usa una function key que se le pasa a Express por `PRECIOS_API_KEY`.

### Cambios en el backend Express

- Un `preciosRemotosService` con la misma interfaz que `sqliteService` (`queryPrice`, `getCatalog`, `checkHealth`, `discretizeOdometer`).
- `pricingService` y el catálogo usan ese servicio si existe `PRECIOS_API_URL`. Si no, usan el SQLite local, así que los tests no cambian.

## Hallazgo: punteros del dataset desfasados

El puntero `.dvc` del dataset en GitHub (md5 `b2d01675…`, 348 MB) no coincide con el de DagsHub (md5 `73d8ef05…`, 27,5 MB). El de DagsHub coincide con el archivo local que se usó para entrenar. El job toma DagsHub como fuente de verdad. Conviene actualizar el puntero de GitHub en el próximo commit.

## Lo que decide quien lo construya

- La librería de SQLite en la Function: `better-sqlite3` (compilado para Linux) o `node:sqlite`. Se elige la que funcione en Flex Consumption y se documenta.
- Si la búsqueda se comparte con `src/api` (mismo código) o se copia: preferir compartir para que no se desfasen.
- Nombres exactos de los recursos, si alguno ya está tomado (el storage account necesita un nombre global único).

## Verificación

- Ejecutar el job a mano dos veces: la primera entrena y publica; la segunda dice "sin cambios" y termina.
- Probar el API con `curl` (Corolla 2015, 85.000 km) y confirmar el mismo precio que el SQLite local.
- Correr la suite de Bun del backend con y sin `PRECIOS_API_URL`.
- Forzar un fallo del job y confirmar que llega el correo.
- Evidencia para la HU #15: captura del historial de ejecuciones del job a las 07:00 UTC y el log de la corrida.
