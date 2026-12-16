# Comandos de pruebas y smoke test

Todos los comandos se ejecutan desde la **raíz del repo**. Requieren Docker y un `.env` en la raíz (con `META_API_KEY` para lo que usa Meta).

Cada bloque se puede copiar y pegar tal cual: no tiene comentarios `#` (zsh los toma como argumentos) ni placeholders. La IP `172.20.10.2` es la de la Mac en la red actual; si cambiás de red, sacá la nueva con `ipconfig getifaddr en0`.

## 0. Levantar el backend

Necesario para smoke, E2E y golden set. Estas pruebas no tienen sesión de Google, así que el backend se levanta **sin login** (`AUTH_REQUIRED=false`). Para volver a exigir login (uso normal de la app), `docker compose up -d api` sin la variable.

Levantar sin login:

```bash
AUTH_REQUIRED=false docker compose up -d api
```

Verificar (debe responder `"status":"connected"` dentro de `database`):

```bash
curl -s http://localhost:3000/health
```

Ver logs si algo falla (Ctrl+C para salir):

```bash
docker compose logs -f api
```

## 1. Unitarias + integración del API (Bun)

Con Bun en Docker (no ensucia `src/api`):

```bash
docker run --rm -v "$PWD/src/api":/src:ro oven/bun:1.4.4 sh -c "cp -r /src /w && cd /w && bun install --frozen-lockfile --ignore-scripts >/dev/null && bun test"
```

Con Bun instalado localmente:

```bash
(cd src/api && bun install && bun test)
```

Un solo archivo:

```bash
(cd src/api && bun test test/pricingService.test.js)
```

Archivos: `src/api/test/*.test.js` (tasación, endpoints, pricingService, seguridad, imágenes).

## 2. Unitarias de ML (pytest)

Todas, en Docker:

```bash
docker compose --profile tools run --rm test-ml
```

Un solo archivo:

```bash
docker compose --profile tools run --rm test-ml pytest tests/test_model_pipeline.py -v
```

Un solo test (por nombre):

```bash
docker compose --profile tools run --rm test-ml pytest tests/test_features_precalculo.py -k test_normalizar_modelo -v
```

Local (con el entorno de `requirements.txt`):

```bash
pytest tests/test_model_pipeline.py tests/test_features_precalculo.py -v
```

## 3. Smoke test del despliegue

Verifica salud, catálogo, tasación, revisión y manejo de errores contra un backend ya levantado sin login (paso 0). Si el backend exige login, el script lo avisa y sale. Sale con código 1 si alguna verificación falla.

Contra `localhost`:

```bash
scripts/smoke_test.sh
```

Contra la IP que usa el teléfono:

```bash
scripts/smoke_test.sh http://172.20.10.2:3000
```

Incluyendo foto real → Meta (`/identificar`):

```bash
CON_META=1 scripts/smoke_test.sh
```

## 4. E2E (Playwright)

Instalación (una sola vez):

```bash
(cd tests/e2e && npm install && npx playwright install chromium)
```

Build web de la app (entra sin login con un usuario de prueba, `EXPO_PUBLIC_SALTAR_LOGIN=true`) y correr las 4 pruebas contra el backend sin login (paso 0):

```bash
(cd tests/e2e && npm run build:app && npm test)
```

Abrir el reporte HTML:

```bash
(cd tests/e2e && npx playwright show-report reporte)
```

Una sola spec:

```bash
(cd tests/e2e && npx playwright test app.spec.mjs)
```

Spec de foto (se salta si el backend no tiene `META_API_KEY`):

```bash
(cd tests/e2e && npx playwright test api-foto.spec.mjs)
```

Contra el backend en la IP del teléfono:

```bash
(cd tests/e2e && API_URL=http://172.20.10.2:3000 npm run build:app && API_URL=http://172.20.10.2:3000 npm test)
```

Con Node 26 hace falta Playwright ≥ 1.63 (ya fijado en `package.json`). Más detalle en [`e2e/README.md`](e2e/README.md).

## 5. Golden set de visión (Meta)

Evalúa `POST /identificar` sobre las 28 fotos etiquetadas de `tests/golden_set/`. Escribe `docs/evidence/golden-set-vision.md` y `tests/golden_set/resultados.json`. Requiere el backend levantado sin login (paso 0).

```bash
docker compose --profile tools run --rm test-ml python tests/golden_set/evaluar_golden_set.py
```

Contra el backend en la IP del teléfono (por defecto usa `http://host.docker.internal:3000`):

```bash
docker compose --profile tools run --rm -e API_URL=http://172.20.10.2:3000 test-ml python tests/golden_set/evaluar_golden_set.py
```

Reconstruir el golden set (descarga las fotos):

```bash
docker compose --profile tools run --rm test-ml python tests/golden_set/construir_golden_set.py
```

## Todo de una vez

```bash
docker compose up -d api
docker run --rm -v "$PWD/src/api":/src:ro oven/bun:1.4.4 sh -c "cp -r /src /w && cd /w && bun install --frozen-lockfile --ignore-scripts >/dev/null && bun test"
docker compose --profile tools run --rm test-ml
scripts/smoke_test.sh
(cd tests/e2e && npm test)
```
