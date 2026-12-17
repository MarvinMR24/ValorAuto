# ADR-0015 — Backend Express en Azure Container Apps

**Estado:** Aceptada
**Fecha:** 2026-12-17
**Completa:** [ADR-0014](0014-azure-reentreno-y-api-precios.md) (pipeline y API de precios en Azure) y [ADR-0001](0001-backend-nodejs-express.md) (el mismo backend, ahora en la nube).
**Relacionado:** `scripts/azure/desplegar_api.sh`, `src/api/config/config.js` (`TRUST_PROXY`), `app/.env.example`

## Contexto

Con ADR-0014, el reentrenamiento y la API de precios quedaron en Azure, pero el backend Express seguía en Docker Compose en una computadora del equipo. Para usar la app, esa computadora tenía que estar prendida y en la misma red que el teléfono.

El equipo quiere que la app solo se arme y se corra en Expo Go, y que todo lo que consulta esté en la nube: el backend en Azure y el login en Supabase. El costo tiene que ser mínimo.

## Decisión

**Container App `ca-valorauto-api`** en el mismo entorno `cae-valorauto` (West US, consumo):
- Tiene ingreso HTTPS público al puerto 3000.
- Usa 0,5 vCPU y 1 GiB, y escala entre **0 y 2 réplicas**: no cuesta nada mientras nadie la usa.
- **No usa registro de imágenes** (el mismo criterio de ADR-0014):
  - `scripts/azure/desplegar_api.sh` arma `src/api` con sus dependencias de producción ya instaladas para linux/amd64 (~26 MB) y las sube a Blob como `despliegue/api.tar.gz`;
  - la app usa la imagen pública `oven/bun:1.4.4`;
  - al arrancar, el contenedor baja el paquete con su identidad administrada (Storage Blob Data Reader), lo descomprime y corre `bun index.js`.
- Cada despliegue cambia la variable `DESPLIEGUE`, lo que crea una revisión nueva que baja el paquete nuevo.
- **Configuración:**
  - `META_API_KEY` y `PRECIOS_API_KEY` son secretos de la app;
  - `SUPABASE_URL` y `PRECIOS_API_URL` (la Function de ADR-0014) son variables comunes;
  - `AUTH_REQUIRED=true` deja el login con Google activo;
  - `TRUST_PROXY=1` hace que, detrás del proxy de Azure, el límite de 10 tasaciones por minuto se cuente por cliente y no sea uno solo para todos.
- **La app** apunta a esa URL con `EXPO_PUBLIC_API_URL` (`app/.env.example`).

Docker Compose queda para desarrollo y pruebas locales.

## Datos medidos (2026-12-17)

- **Smoke test contra la URL de Azure** (`scripts/smoke_test.sh <URL>`, con el login apagado solo durante la prueba): 8/8 OK.
  - Con `CON_META=1`, `/identificar` reconoce la foto del Corolla 2015.
- **Con el login activo:** `/catalogo` sin token responde 401.
- **`/health`:** `fuente: "azure"`, 80.520 filas.
- **Arranque en frío:** la Container App bajó a 0 réplicas a los ~6 min sin uso. La primera consulta tardó **32,5 s** (contenedor + paquete + Function de precios) y la siguiente, **0,7 s**.
  - Como la app esperaba 15 s, se hicieron dos cambios. Al abrir, la app despierta el backend (`despertarServidor()` llama a `/health` mientras el usuario inicia sesión). Además, las consultas normales esperan 45 s. Las pruebas E2E siguen 4/4.

## Alternativas consideradas

- **Azure Container Registry + imagen propia:** el arranque es más rápido, pero cuesta ~US$5/mes fijos.
- **App Service (plan gratuito F1):** no tiene Bun ni escala a cero, y tiene una cuota diaria de CPU.
- **Backend como Azure Functions:** obliga a reescribir las rutas Express (multer, middlewares, Swagger).
- **Que la app llame directo a la Function de precios:** la app perdería la identificación con Meta, la revisión, la conversión a Bs y el respaldo de Meta. Además, las claves quedarían dentro de la app.

## Consecuencias

- **Uso de la app:** la computadora del equipo ya no hace falta para usarla, y el teléfono puede estar en cualquier red.
- **Costo:** en reposo es cero (escala a 0). El uso de una defensa o una demo entra en la capa gratuita de Container Apps (180.000 vCPU-s y 360.000 GiB-s por mes).
- **Arranque en frío:** después de ~6 minutos sin uso, la primera consulta tarda ~32 s. La app lo cubre despertando el servidor durante el login.
- **Antes de una demo:** conviene abrir la app (o `/health`) un minuto antes, o subir `minReplicas` a 1 mientras dure, con un costo de centavos por hora: `az containerapp update -g rg-valorauto -n ca-valorauto-api --min-replicas 1`, y después volver a `--min-replicas 0`.
- **Cambios en el backend:** cada cambio se publica con `bash scripts/azure/desplegar_api.sh`. No hay despliegue automático desde GitHub.
