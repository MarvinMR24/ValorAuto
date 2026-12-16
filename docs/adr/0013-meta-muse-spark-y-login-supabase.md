# ADR-0013 — Meta (Muse Spark) reemplaza a Gemini, y login con Google vía Supabase

**Estado:** Aceptada
**Fecha:** 2026-12-15
**Reemplaza:** el proveedor de IA de [ADR-0004](0004-gemini-vision-vs-modelo-propio.md) y [ADR-0011](0011-gemini-checklist-inspeccion.md). Sus reglas siguen vigentes; solo cambia el proveedor.
**Relacionado:** `src/api/services/meta.service.js`, `src/api/middlewares/auth.middleware.js`, `app/src/services/supabase.ts`, `app/src/screens/LoginScreen.tsx`, `app/src/components/BarraSuperior.tsx`

## Contexto

Hasta ahora Gemini hacía tres cosas en el backend:
1. Identificar marca, modelo y año desde la foto (`/identificar`, `/tasacion`).
2. Generar las fallas comunes y qué revisar primero (`/revision`).
3. Estimar un precio de respaldo cuando el modelo no está en `precalc.db`.

El equipo decidió usar solo Meta como proveedor de IA. Además, la app no tenía usuarios: el equipo quiere saber quién la usa y controlar el tráfico, sin guardar nada más del usuario.

## Decisión

**1. IA: Meta Model API, modelo `muse-spark-1.3`** (respaldo `muse-spark-1.2` ante 429/5xx), en `https://api.meta.ai/v1`.
- La API es compatible con Chat Completions. Se llama con `fetch`, sin SDK: la imagen va como data URL en base64 y se pide `response_format: json_object`.
- Se usa `reasoning_effort: "minimal"`. Con la foto de prueba del Corolla 2015 la respuesta bajó de ~13 s a ~3,5 s, con el mismo resultado.
- `meta.service.js` mantiene la interfaz de `gemini.service.js` (`identifyVehicle`, `generateInspectionTips`, `estimateUsMarketPrice`), con el mismo prompt, las mismas validaciones, la caché SHA-256, el timeout y el checklist genérico de respaldo.
- Las reglas de ADR-0004 y ADR-0011 no cambian: la IA nunca da precios en la identificación ni en la revisión; el precio sale de `precalc.db`, y la única excepción es el respaldo, marcado como `fuente: "meta_estimacion"`.
- Se eliminan `gemini.service.js`, la dependencia `@google/genai` y las variables `GEMINI_*`.

**2. Login: Google vía Supabase Auth.**
- La app abre Google en el navegador del sistema con PKCE. Google vuelve a Supabase y Supabase vuelve a la app (`exp://…/--/auth-callback` en Expo Go, `valorauto://auth-callback` instalada). Así funciona en Expo Go, donde el login nativo de Google no es posible.
- Toda ruta del backend, salvo `/health` y `/docs`, exige `Authorization: Bearer <access_token>`. El token se verifica localmente con las claves públicas del proyecto (JWKS, ES256, con `jose`): se comprueban issuer, audience `authenticated` y vencimiento, sin llamar a Supabase en cada request.
- Quién entra se ve en Supabase → Authentication → Users (nombre, email, último ingreso), y cada request queda en el log del backend con el email del usuario.
- No se crea ninguna tabla ni se guarda historial: el objetivo es solo identificar y medir el acceso.

## Alternativas consideradas

- **Login nativo de Google** (`@react-native-google-signin`): no funciona en Expo Go y obliga a un development build en iPhone.
- **Flujo OAuth propio en el backend:** exige una URL HTTPS pública (túnel) para el callback de Google; Supabase ya resuelve ese paso.
- **Verificar la sesión preguntando a Supabase en cada request:** detecta al instante una sesión revocada, pero suma una llamada de red por request. Para medir el tráfico no hace falta.
- **Mantener Gemini como respaldo de Meta:** descartado por decisión del equipo (un solo proveedor).

## Consecuencias

- La app ya no se usa sin cuenta de Google. Para que cualquier persona pueda entrar, la pantalla de consentimiento de Google debe estar en "In production".
- La API ya no sirve a clientes sin sesión. Las pruebas automatizadas desactivan la sesión (`AUTH_REQUIRED=false`) salvo `test/auth.test.js`, que la prueba con claves generadas localmente.
- Las métricas del golden set de visión (`docs/evidence/golden-set-vision.md`) se midieron con Gemini y no aplican a Meta sin volver a correrlo.
