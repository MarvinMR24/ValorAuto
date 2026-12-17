# ADR-0014 — Reentrenamiento nocturno y API de precios en Azure

**Estado:** Aceptada
**Fecha:** 2026-12-16
**Completa:** [ADR-0003](0003-precalculo-nocturno-vs-tiempo-real.md) (el job nocturno con chequeo de cambios ahora corre en la nube) y [ADR-0007](0007-sqlite-lectura-rapida.md) (la misma base SQLite, servida desde una Function).
**Relacionado:** `scripts/azure/`, `src/precios-func/`, `src/api/services/preciosRemotos.service.js`, `src/api/services/servicioPrecios.js`, diseño en `docs/superpowers/specs/2026-12-16-azure-reentreno-y-api-precios-design.md`

## Contexto

La HU #15 pide que los precios se actualicen solos a las 3:00 AM (hora de Bolivia), y que se reentrene solo cuando cambian los datos. `scripts/nightly_retrain.py` ya implementaba la detección de cambios, pero nadie del equipo tenía una máquina prendida todo el día para agendarlo (R6, R25).

El equipo quiere tres cosas en la nube, con el menor costo posible:
- el reentrenamiento automático;
- la base `precalc.db` que genera;
- una API sin servidor (al estilo "Lambda + EventBridge") que consulte esa base por auto.

El backend Express y la app no se mueven.

Hay dos restricciones:
- La suscripción "Azure for Students" solo permite 5 regiones y 1 entorno de Container Apps por región.
- No se quiere subir todo el repo a GitHub para desplegar: solo el código del modelo.

## Decisión

Todo va en el grupo de recursos `rg-valorauto`, en **West US**. Es la región más barata en cómputo de las permitidas que tiene Functions Flex Consumption; Chile no la tiene.

**1. Reentrenamiento: Container Apps Job `job-reentreno`**
- Corre con cron `0 7 * * *` (07:00 UTC = 03:00 en Bolivia), en un entorno de solo consumo: US$0 en reposo.
- Usa la imagen pública `python:3.10-slim`, sin registro de imágenes, con 2 vCPU y 4 GiB.
- Al arrancar baja `job_reentreno.py` desde Blob. Para autenticarse usa su identidad administrada; no hay claves de Storage.
- Lee el puntero `.dvc` del repo de datos en DagsHub y compara su md5 con `precalc/estado.json`.
  - **Si es igual,** registra `FIN resultado=sin_cambios` y termina.
  - **Si cambió:**
    1. baja el paquete del pipeline (`pipeline/valorauto-pipeline.tar.gz`: solo `src/model`, `src/pipeline`, los scripts de entrenamiento y la config de DVC);
    2. instala dependencias, hace `dvc pull` y corre `scripts/sync_dagshub_model.py`, que entrena, registra en MLflow y promueve a Production;
    3. valida que la base tenga filas;
    4. sube `precalc.db` y `precalc.json`, y **por último** `estado.json`.
  - Si algo falla, el estado no se actualiza y la próxima noche reintenta.
- Los secretos de DagsHub son secretos del job y no se imprimen en los logs.

**2. API de precios: Function App `func-valorauto-precios`** (Flex Consumption, Node 22)
- Tiene tres rutas: `GET /api/precio`, `GET /api/catalogo` y `GET /api/salud`, con clave de función en la cabecera `x-functions-key`.
- Baja `precalc.db` de Blob a `/tmp` y la consulta con el mismo `sqlite.service.js` del backend, así que la búsqueda es idéntica.
- Como mucho una vez por minuto revisa el etag del blob. Si cambió, cambia de base sin reiniciar.

**3. Express usa la API de la nube si `PRECIOS_API_URL` está definida.**
- Sin esa variable sigue leyendo `data/precalc.db` local, como antes.
- Si la API no responde, la tasación devuelve 503 `precios_no_disponible`, y la app muestra un mensaje para reintentar.

**4. Alertas por correo** (grupo de acción `ag-valorauto`):
- `alerta-reentreno-fallo` avisa si aparece `[reentreno] FALLO` en los logs;
- `alerta-reentreno-no-corrio` avisa si en 26 h no hubo ningún `[reentreno] FIN`.

## Datos medidos (2026-12-16)

| Corrida | Resultado | Duración |
|---|---|---|
| Con cambios en el dataset | Reentrenó XGBoost (RMSE 5.301,16 · MAE 3.243,42 · R² 0,8596), registró **ValorAuto_Model v5 → Production**, subió `precalc.db` con **80.520 filas** (11,8 MB) | 3 min 13 s (de esos, ~1 min 48 s son instalar dependencias) |
| Sin cambios | `FIN resultado=sin_cambios` | 35 s |
| Falla forzada (sin `DAGSHUB_USER`) | Ejecución `Failed`, log `[reentreno] FALLO KeyError: 'DAGSHUB_USER'`, `estado.json` sin cambios, ningún secreto en el log | segundos |

- Corolla 2015 con 85.000 km: la API de Azure devuelve 12.422,95 USD (rango 9.180–15.666). El servicio SQLite local, leyendo la misma base, da exactamente lo mismo. Una consulta tarda ~1 s ida y vuelta.
- `scripts/smoke_test.sh` pasó completo con Express usando la API de Azure: `/health` mostró `fuente: "azure"`.

## Alternativas consideradas

- **AWS (Lambda + EventBridge):** es equivalente, pero el equipo ya tiene créditos de Azure for Students.
- **Function con timer para reentrenar:** obliga a meter XGBoost, MLflow y DVC en el paquete de una Function y a convivir con sus límites de tiempo y memoria. Un Container Apps Job corre el mismo pipeline de Python que en local, en un contenedor común.
- **Imagen propia en Azure Container Registry:** cuesta ~US$5/mes fijos. Instalar dependencias solo cuando hay que entrenar cuesta ~2 min por reentreno.
- **Desplegar desde GitHub (Actions):** obliga a subir todo el repo. Se empaqueta solo el código del modelo con `scripts/azure/publicar_pipeline.sh`.
- **Servir la base desde Azure SQL o Cosmos DB:** tiene costo fijo y obliga a reescribir la búsqueda. SQLite en `/tmp` reutiliza el código tal cual (ADR-0007).

## Consecuencias

- **Costo:** la API y el job entran en las capas gratuitas (180.000 vCPU-s/mes en Container Apps; 100.000 GB-s y 250.000 ejecuciones/mes en Functions). Blob y logs cuestan centavos. Las dos alertas cuestan ~US$1/mes.
- **Datos:** el job detecta cambios en el repo de datos de DagsHub, no en GitHub. Un dataset nuevo se sube con `dvc push` y se actualiza el puntero en DagsHub.
- **Código:** un cambio en el código del modelo se publica a mano con `bash scripts/azure/publicar_pipeline.sh`, y un cambio en la API con `bash scripts/azure/desplegar_funcion.sh`.
- **Infraestructura:** `bash scripts/azure/crear_infra.sh` crea o repara toda la infraestructura. Es idempotente y lee las credenciales del `.env`.
- **Riesgos:** R6 pasa a mitigado (alertas por correo) y R10 queda medido (3 min 13 s).
- **Arranque en frío:** la primera consulta después de un rato sin uso tarda más, porque la Function arranca y baja la base de ~12 MB. Las siguientes salen de la base ya cargada.
