# Reentrenamiento nocturno y API de precios en Azure — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un job en Azure que cada día a las 3:00 AM de Bolivia reentrena solo si cambió el dataset en DagsHub y publica `precalc.db` en Blob, más una Azure Function que sirve precio y catálogo desde esa base, y que el backend Express puede usar en vez del archivo local.

**Architecture:**
- **Job:** Container Apps Job con cron `0 7 * * *` sobre la imagen pública `python:3.10-slim`. Baja de Blob un paquete con solo el código del modelo; con biblioteca estándar compara el hash del dataset de DagsHub con el guardado en Blob, y solo si cambió instala dependencias, entrena (`scripts/sync_dagshub_model.py`) y sube la base.
- **API:** Function (Flex Consumption, Node 22) que reutiliza `sqlite.service.js` del backend, copiado al empaquetar, y recarga la base cuando cambia el ETag del blob.

**Tech Stack:** Azure CLI (`az`), Container Apps Jobs, Azure Functions v4 Node (modelo de programación v4), Blob Storage con identidad administrada, Log Analytics, alertas de consulta programada; Python 3.10 stdlib + pytest; Bun test.

**Spec:** [`docs/superpowers/specs/2026-12-16-azure-reentreno-y-api-precios-design.md`](../specs/2026-12-16-azure-reentreno-y-api-precios-design.md)

## Global Constraints

- **Sin commits ni push del agente:** el usuario commitea. Cada tarea termina con "listar archivos para el commit del usuario", no con `git commit`.
- **Secretos:** nunca imprimir valores de `.env`. Las credenciales de DagsHub (`MLFLOW_TRACKING_USERNAME`/`MLFLOW_TRACKING_PASSWORD`) se leen del `.env` raíz dentro de los scripts y se pasan como secretos del job.
- **Región** `westus`. **Grupo de recursos** `rg-valorauto`. Etiqueta `proyecto=valorauto` en todos los recursos.
- **Cron** `0 7 * * *` (UTC) = 3:00 AM en Bolivia (UTC-4, sin horario de verano).
- **Fuente de verdad del dataset:** `https://dagshub.com/api/v1/repos/SNARF3/ValorAutoData/raw/main/data/vehicles/vehicles_clean.csv.dvc`, con auth básica (usuario y token de DagsHub).
- **Blob:** contenedor `precalc` con `precalc.db`, `precalc.json` y `estado.json`; contenedor `pipeline` con `valorauto-pipeline.tar.gz`.
- **Sin registro de imágenes (ACR) y sin GitHub** en el despliegue.
- **Logs del job:** cada corrida termina con una línea `[reentreno] FIN resultado=<sin_cambios|reentrenado>`, o con `[reentreno] FALLO <motivo>` y código de salida 1.
- **Correo de alertas:** `marvin.mollo@ucb.edu.bo`.
- **Sin `PRECIOS_API_URL`,** el backend se comporta exactamente como hoy: SQLite local. Las suites existentes no cambian.

## Review Focus

1. **Corrida sin cambios:** no debe instalar dependencias ni tocar `precalc.db`. Test: `test_sin_cambios_no_entrena_ni_sube` (Tarea 1).
2. **Entrenamiento que falla a mitad:** no debe subir `precalc.db` ni actualizar `estado.json`; el próximo día tiene que reintentar. Test: `test_fallo_de_entrenamiento_no_actualiza_estado` (Tarea 1).
3. **Base generada vacía o sin la tabla:** se rechaza antes de publicarla. Test: `test_base_vacia_se_rechaza` (Tarea 1).
4. **Function con base nueva publicada mientras atiende:** debe pasar a la nueva sin reiniciar y sin servir una a medio bajar (descarga a archivo temporal, luego rename). Test: `recarga cuando cambia el ETag y no antes de 60 s` (Tarea 3).
5. **API de la nube caída o lenta** con `PRECIOS_API_URL` configurada: Express responde el error 503 existente (`servicio_no_disponible`), no un 500. Test: `si la API de precios no responde, queryPrice lanza error con status 503` (Tarea 4).

---

### Task 1: Script del job (`job_reentreno.py`)

**Files:**
- Create: `scripts/azure/job_reentreno.py`
- Create: `scripts/azure/__init__.py` (vacío)
- Test: `tests/test_job_reentreno.py`

**Interfaces:**
- Produces:
  - `leer_hash_dagshub(abrir_url, usuario: str, token: str) -> tuple[str, str]` → `(md5, contenido_del_puntero)`.
  - `class Blob(cuenta: str, obtener_token, abrir_url)` con:
    - `descargar(contenedor: str, nombre: str) -> bytes | None` (`None` si 404);
    - `subir(contenedor: str, nombre: str, datos: bytes, tipo: str) -> None`.
  - `token_identidad(abrir_url) -> str`: usa las variables de entorno `IDENTITY_ENDPOINT` e `IDENTITY_HEADER`, recurso `https://storage.azure.com/`.
  - `validar_precalc(ruta: Path) -> int`: devuelve las filas de `precalculated_prices` y lanza `ValueError` si la tabla falta o está vacía.
  - `ejecutar(entorno: dict, blob: Blob, abrir_url, correr) -> int`: código de salida. `correr(cmd: list[str], cwd: Path, env: dict) -> None` lanza en caso de error.

**Requisitos:**
- Solo biblioteca estándar (`urllib`, `json`, `sqlite3`, `tarfile`, `subprocess`, `hashlib`).
- Flujo de `ejecutar`:
  1. Hash de DagsHub contra `estado.json["hash"]`.
  2. Si son iguales: imprime `FIN resultado=sin_cambios` y devuelve 0.
  3. Si no:
     - bajar `pipeline/valorauto-pipeline.tar.gz` y extraerlo en `/tmp/trabajo`;
     - escribir el puntero de DagsHub en `data/vehicles/vehicles_clean.csv.dvc`;
     - correr, en orden:
       - `pip install -r requirements-job.txt`;
       - `dvc remote modify origin --local auth basic`, luego `... --local user <u>`, luego `... --local password <t>`;
       - `dvc pull data/vehicles/vehicles_clean.csv.dvc`;
       - `python -m scripts.sync_dagshub_model`;
     - `validar_precalc(data/precalc.db)`;
     - subir, en este orden: `precalc.db`, después `precalc.json` (`{"version": <fecha ISO>, "filas", "hash_dataset", "generado_en"}`) y al final `estado.json` (`{"hash", "fecha"}`);
     - imprime `FIN resultado=reentrenado` y devuelve 0.
- Cualquier excepción imprime `[reentreno] FALLO <tipo>: <mensaje>` (sin secretos) y devuelve 1.
- `__main__` arma `Blob` con `AZURE_STORAGE_ACCOUNT` y llama a `sys.exit(ejecutar(...))`.

- [ ] **Step 1: Escribir los tests con fakes**

Se usan fakes de `abrir_url`, `Blob` en memoria (dict) y `correr`, que registra los comandos y crea un `precalc.db` de prueba.

```python
def test_sin_cambios_no_entrena_ni_sube(...):
    # estado.json con el mismo md5 que devuelve DagsHub
    assert ejecutar(...) == 0
    assert comandos == []
    assert "precalc.db" not in blob.subidos

def test_con_cambios_entrena_y_publica_en_orden(...):
    assert ejecutar(...) == 0
    assert [n for _, n in blob.orden_subidas] == ["precalc.db", "precalc.json", "estado.json"]
    assert json.loads(blob.datos["precalc", "estado.json"])["hash"] == "73d8ef056c15b2721e9c12a91efcf330"
    assert any(c[:3] == ["python", "-m", "scripts.sync_dagshub_model"] for c in comandos)

def test_escribe_el_puntero_de_dagshub_antes_del_dvc_pull(...): ...

def test_fallo_de_entrenamiento_no_actualiza_estado(...):
    # correr lanza CalledProcessError en sync_dagshub_model
    assert ejecutar(...) == 1
    assert blob.subidos == []

def test_base_vacia_se_rechaza(...):
    # precalc.db con la tabla y 0 filas
    assert ejecutar(...) == 1
    assert "precalc.db" not in blob.subidos

def test_primera_corrida_sin_estado_entrena(...):
    # descargar estado.json devuelve None
    assert ejecutar(...) == 0

def test_el_log_de_fallo_no_contiene_el_token(capsys, ...):
    assert TOKEN not in capsys.readouterr().out
```

- [ ] **Step 2: Correr y ver que fallan**

Run: `docker compose --profile tools run --rm test-ml pytest tests/test_job_reentreno.py -v`
Expected: FAIL (`ModuleNotFoundError: scripts.azure.job_reentreno`).

- [ ] **Step 3: Implementar `scripts/azure/job_reentreno.py` con las firmas de arriba**

- [ ] **Step 4: Correr y ver que pasan, incluida la suite ML existente**

Run: `docker compose --profile tools run --rm test-ml pytest tests/test_job_reentreno.py tests/test_model_pipeline.py tests/test_features_precalculo.py -v`
Expected: todo PASS.

- [ ] **Step 5: Listar los archivos para el commit del usuario**

---

### Task 2: Infraestructura y publicación del pipeline

**Files:**
- Create: `scripts/azure/crear_infra.sh`
- Create: `scripts/azure/publicar_pipeline.sh`
- Create: `requirements-job.txt`: pandas, numpy, scikit-learn, xgboost, mlflow==3.16.1, matplotlib, dvc, python-dotenv, dagshub. Las versiones de mlflow y del resto deben coincidir con `docker/Dockerfile`.
- Create: `scripts/azure/README.md`

**Interfaces:**
- Consumes: `scripts/azure/job_reentreno.py` (Tarea 1). El arranque del job es un comando `python -c` corto que, con la identidad administrada, baja `pipeline/job_reentreno.py` a `/tmp/job.py` y lo ejecuta.
- Produces:
  - recursos con estos nombres: storage `stvalorauto<sufijo>`, en `scripts/azure/.estado-infra` (en `.gitignore`); `log-valorauto`; `cae-valorauto`; `job-reentreno`; `func-valorauto-precios`; `ag-valorauto`;
  - variables que leen las otras tareas desde `.estado-infra`: `CUENTA_STORAGE`, `URL_FUNCION`.

**Requisitos de `crear_infra.sh`:**
- Idempotente: si un recurso existe, sigue de largo. Usa `set -euo pipefail` y no imprime secretos.
- **Storage:** Standard_LRS, sin acceso público a blobs, contenedores `precalc` y `pipeline`.
- **Job:**
  - entorno de consumo con Log Analytics;
  - trigger `Schedule`, cron `0 7 * * *`, `replica-timeout` 3600, `replica-retry-limit` 0, 4 vCPU y 8 GiB;
  - identidad del sistema con rol `Storage Blob Data Contributor` en la cuenta;
  - secretos `dagshub-usuario` y `dagshub-token`, leídos del `.env`;
  - variables `AZURE_STORAGE_ACCOUNT`, `DAGSHUB_USER=secretref:dagshub-usuario`, `DAGSHUB_TOKEN=secretref:dagshub-token`, y `MLFLOW_TRACKING_URI`, `MLFLOW_TRACKING_USERNAME`, `MLFLOW_TRACKING_PASSWORD` (los dos últimos como secretref).
- **Function App:** Flex Consumption, runtime `node` 22, identidad del sistema con `Storage Blob Data Reader`, settings `AZURE_STORAGE_ACCOUNT`, `DB_PATH=/tmp/precalc.db` y `LOG_LEVEL=info`.
- **Alertas** (grupo de acción con el correo de Global Constraints), dos alertas de consulta programada sobre `ContainerAppConsoleLogs_CL` del job, cada 1 h:
  - (a) aparece `[reentreno] FALLO` en la última hora;
  - (b) no hay ningún `[reentreno] FIN` en las últimas 26 h.

**Requisitos de `publicar_pipeline.sh`:**
- Arma `valorauto-pipeline.tar.gz` con:
  - `src/__init__.py`, `src/model/`, `src/pipeline/`;
  - `scripts/sync_dagshub_model.py`, `scripts/train_new_models.py`, `scripts/azure/`;
  - `requirements-job.txt`;
  - `.dvc/config` con `core.no_scm = true`, agregado solo dentro del paquete;
  - `data/vehicles/vehicles_clean.csv.dvc`.
- Excluye `__pycache__`.
- Lo sube a `pipeline/` junto con `job_reentreno.py` suelto. Usa `az storage blob upload --auth-mode login`.

- [ ] **Step 1: Correr `bash scripts/azure/crear_infra.sh`**
Expected: termina con código 0 e imprime los nombres de los recursos. `az resource list -g rg-valorauto -o table` muestra storage, workspace, entorno, job, function app y las alertas.

- [ ] **Step 2: Correr `bash scripts/azure/crear_infra.sh` otra vez**
Expected: código 0 sin crear nada nuevo (idempotente).

- [ ] **Step 3: Correr `bash scripts/azure/publicar_pipeline.sh`**
Expected: `az storage blob list -c pipeline --account-name $CUENTA_STORAGE --auth-mode login -o table` muestra `valorauto-pipeline.tar.gz` y `job_reentreno.py`. Además, `tar -tzf` del paquete no incluye `app/`, `src/api/`, `notebooks/` ni `.env`.

- [ ] **Step 4: Primera ejecución manual del job**
Run: `az containerapp job start -g rg-valorauto -n job-reentreno` y seguir la ejecución hasta que termine.
Expected: estado `Succeeded`, log `FIN resultado=reentrenado`, y `precalc.db`, `precalc.json` y `estado.json` en el contenedor `precalc`.

- [ ] **Step 5: Segunda ejecución manual**
Expected: `Succeeded` en menos de 2 min, con log `FIN resultado=sin_cambios`.

- [ ] **Step 6: Probar la alerta de fallo**
Run: `az containerapp job start -g rg-valorauto -n job-reentreno --env-vars DAGSHUB_TOKEN=invalido`
Expected: la ejecución queda `Failed`, el log tiene `[reentreno] FALLO` sin el token, y llega el correo de alerta en ≤ 1 h. `estado.json` no cambia.

- [ ] **Step 7: Listar los archivos para el commit del usuario.** Agregar `scripts/azure/.estado-infra` a `.gitignore`.

---

### Task 3: Azure Function de precios

**Files:**
- Create: `src/precios-func/package.json`: dependencias `@azure/functions` ^4, `@azure/storage-blob`, `@azure/identity`, `better-sqlite3`, `fuse.js`, `pino`, `pino-http`, `dotenv`. `"main": "src/index.js"`, `"type": "module"`.
- Create: `src/precios-func/host.json`
- Create: `src/precios-func/src/index.js`: registro de las rutas HTTP.
- Create: `src/precios-func/src/baseRemota.js`: descarga y recarga de la base.
- Create: `src/precios-func/src/manejadores.js`: lógica pura de las rutas.
- Create: `scripts/azure/desplegar_funcion.sh`: copia `src/api/services/sqlite.service.js`, `src/api/utils/{normalizer,logger}.js` y `src/api/config/config.js` a `src/precios-func/compartido/{services,utils,config}/`, que va en `.gitignore`, arma un zip (sin `node_modules`) y publica con `az functionapp deployment source config-zip -g rg-valorauto -n func-valorauto-precios --src <zip> --build-remote true`. Azure Functions Core Tools (`func`) no está instalado en la Mac y no hace falta.
- Test: `src/precios-func/test/manejadores.test.js`, `src/precios-func/test/baseRemota.test.js`

**Interfaces:**
- Consumes: `SqlitePrecalcService` de `src/api/services/sqlite.service.js`: `queryPrice({manufacturer, model, year, type, odometer})`, `getCatalog()`, `checkHealth()`, `discretizeOdometer(km)`.
- Produces (contrato HTTP que consume la Tarea 4; todas las rutas con `authLevel: 'function'`):
  - `GET /api/precio?marca&modelo&anio&km[&tipo]` → 200 con el mismo objeto que devuelve `queryPrice`; 404 `{error:'combinacion_no_precalculada'}` si devuelve `null`; 400 `{error:'datos_invalidos'}` si falta marca, año o km, o si no son numéricos.
  - `GET /api/catalogo` → 200 con lo que devuelve `getCatalog()`.
  - `GET /api/salud` → 200 `{estado:'ok', base:{version, filas, etag}}`; 503 si no hay base.
  - `crearBaseRemota({descargarSiCambio, crearServicio, ahora, intervaloMs = 60000}) -> { servicio(): Promise<SqlitePrecalcService> }`.

**Requisitos de `baseRemota.js`:**
- La primera llamada baja `precalc/precalc.db` a `/tmp/precalc.db.tmp`, hace `rename` a `/tmp/precalc.db` y crea el servicio.
- Las llamadas siguientes consultan el ETag como máximo cada `intervaloMs`. Si cambió, bajan y renombran de nuevo, cierran el servicio anterior (`db.close()`) y crean uno nuevo.
- Las llamadas concurrentes comparten la misma descarga en curso.

- [ ] **Step 1: Escribir los tests (Bun, con fakes de descarga y servicio)**

```js
test('precio válido devuelve 200 con el resultado de queryPrice', ...)
test('sin combinación devuelve 404 combinacion_no_precalculada', ...)
test('km no numérico devuelve 400 datos_invalidos', ...)
test('salud sin base devuelve 503', ...)
test('recarga cuando cambia el ETag y no antes de 60 s', ...)   // ahora() controlado
test('dos llamadas simultáneas hacen una sola descarga', ...)
test('si la descarga nueva falla, sigue sirviendo la base anterior', ...)
```

- [ ] **Step 2: Correr y ver que fallan**
Run: `docker run --rm -v "$PWD/src/precios-func":/src:ro oven/bun:1.4.4 sh -c "cp -r /src /w && cd /w && bun install --ignore-scripts >/dev/null && bun test"`
Expected: FAIL (módulos inexistentes).

- [ ] **Step 3: Implementar `manejadores.js`, `baseRemota.js` e `index.js`.** `index.js` arma `descargarSiCambio` con `BlobClient` y `DefaultAzureCredential`.

- [ ] **Step 4: Correr los tests y ver que pasan.**

- [ ] **Step 5: Desplegar y probar en vivo**
Run: `bash scripts/azure/desplegar_funcion.sh`, y después `curl "$URL_FUNCION/api/precio?marca=toyota&modelo=corolla&anio=2015&km=85000&code=<clave>"`.
Expected:
- `precio_estimado` igual al de `POST /tasacion/datos` local con los mismos datos (13400);
- `/api/salud` muestra la versión de `precalc.json`;
- sin `code`, responde 401.

- [ ] **Step 6: Listar los archivos para el commit del usuario.** Agregar `src/precios-func/compartido/` y `src/precios-func/node_modules/` a `.gitignore`.

---

### Task 4: Express usa la API de la nube cuando se configura

**Files:**
- Create: `src/api/services/preciosRemotos.service.js`
- Create: `src/api/services/servicioPrecios.js`: exporta `servicioPrecios`. Si `config.preciosApi.url` existe, es una instancia de `PreciosRemotosService`; si no, el `sqliteService` local.
- Modify: `src/api/config/config.js` (bloque `preciosApi: { url: PRECIOS_API_URL, clave: PRECIOS_API_KEY, timeoutMs: 5000 }`), `src/api/services/pricingService.js` (dependencia por defecto), `src/api/controllers/vehiculo.controller.js` (catálogo) y `src/api/index.js` (`/health`).
- Modify: `src/api/.env.example`, `.env.example` (raíz)
- Test: `src/api/test/preciosRemotos.test.js`

**Interfaces:**
- Consumes: el contrato HTTP de la Tarea 3.
- Produces: `class PreciosRemotosService({url, clave, timeoutMs, fetchImpl})` con la misma interfaz que `SqlitePrecalcService`:
  - `queryPrice(params)`: 404 → `null`;
  - `getCatalog()`;
  - `checkHealth()` → `{status:'connected'|'disconnected', fuente:'azure', ...}`;
  - `discretizeOdometer(km)`: local, mismos rangos.

- [ ] **Step 1: Escribir los tests (fetch simulado)**

```js
test('queryPrice arma la URL con marca, modelo, anio, km, tipo y la clave', ...)
test('404 de la API se traduce en null', ...)
test('si la API de precios no responde, queryPrice lanza error con status 503', ...) // timeout
test('getCatalog devuelve el JSON de /api/catalogo', ...)
test('sin PRECIOS_API_URL, servicioPrecios es el SQLite local', ...)
```

- [ ] **Step 2: Correr y ver que fallan**
Run: el comando de la suite Bun de `src/api` (ver `tests/readme.comands.md`).

- [ ] **Step 3: Implementar el servicio y el selector, y cambiar los tres consumidores a `servicioPrecios`.**

- [ ] **Step 4: Correr la suite completa: los 82 tests anteriores más los nuevos, todos PASS.**

- [ ] **Step 5: Prueba integrada**
Levantar el backend con `PRECIOS_API_URL`/`PRECIOS_API_KEY` en el `.env`, con `AUTH_REQUIRED=false docker compose up -d --build api`. Después correr `scripts/smoke_test.sh`.
Expected: OK, y `/health` muestra la fuente `azure`. Al terminar, volver a `docker compose up -d api` con login.

- [ ] **Step 6: Listar los archivos para el commit del usuario.**

---

### Task 5: Documentación y evidencia de la HU #15

**Files:**
- Modify:
  - `scripts/README.md`: reemplazar la "nota honesta" sobre cron por el estado real en Azure;
  - `docs/architecture/secuencia-tasacion.md`: el título "el cron nocturno no está desplegado" y el flujo 2;
  - `docs/risk-register.md`: R6 pasa a Mitigado (alertas), R10 con el tiempo medido de la corrida;
  - `README.md`: sección de despliegue.
- Create: `docs/adr/0014-azure-reentreno-y-api-precios.md` (Contexto / Decisión / Alternativas / Consecuencias, con el formato de los ADR existentes) y su fila en `docs/adr/README.md`.

- [ ] **Step 1: Escribir los docs con los datos medidos:**
  - duración de la corrida con reentreno y de la corrida sin cambios (Tarea 2, steps 4 y 5);
  - versión de MLflow registrada;
  - filas de `precalc.db`.

- [ ] **Step 2: Comprobar que no queden afirmaciones viejas sobre el cron**
Run: `grep -rn -i "no está desplegado\|nadie del equipo tiene una máquina\|no hay un servidor 24/7" docs scripts README.md`
Expected: sin resultados.

- [ ] **Step 3: Listar los archivos para el commit del usuario y las capturas de evidencia para ClickUp:** historial de ejecuciones del job y log de `FIN`.
