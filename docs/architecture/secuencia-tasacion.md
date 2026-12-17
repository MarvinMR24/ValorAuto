# Diagrama de Secuencia — Tasación de Autos con IA

Secuencia real del MVP (2026-10-26): los dos flujos de la app, el manejo de errores de Meta y el pipeline que deja los precios precalculados. Para la vista de contenedores y componentes ver [`C4-ValorAuto.md`](C4-ValorAuto.md). Contratos: [`specs/tasacion`](../../openspec/changes/endpoint-tasacion-mvp/specs/tasacion/spec.md) y [`specs/app-tasacion`](../../openspec/changes/app-dos-flujos-tasacion/specs/app-tasacion/spec.md).

## Flujo 1 — Tasación desde la app

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuario
    participant App as App (Expo Go)
    participant API as API (Bun/Express)
    participant G as Meta
    participant DB as precalc.db

    U->>App: Abre la app y elige un flujo
    App->>API: GET /catalogo
    API->>DB: marcas y modelos por popularidad
    API-->>App: {marcas, modelos, anio_min, anio_max}

    alt "Usar una foto"
        U->>App: Toma o elige una foto
        App->>App: Achica la foto a 1280 px (JPEG 0.7)
        App->>API: POST /identificar (multipart, campo imagen)
        API->>API: Valida tamaño/tipo, sharp → 800 px, magic bytes, caché SHA-256
        API->>G: imagen + prompt (JSON estricto, sin precios)
        alt Modelo principal saturado (429/503)
            API->>G: Reintento único con el modelo de respaldo
        end
        G-->>API: {manufacturer, model, year, type, confidence}
        API-->>App: 200 {marca, modelo, anio, tipo, confianza} o 400/422/503
        App->>U: Prellena el formulario (editable) o muestra el error
    end

    U->>App: Revisa o completa marca, modelo, año y km → "Ver precio"
    App->>API: POST /tasacion/datos {marca, modelo, anio, kilometraje, tipo?}
    API->>API: Zod: km 0..500.000, año válido, marca/modelo sin caracteres de instrucciones
    API->>DB: (marca, model_base, año, km≈) → si no hay: promedio marca+año(+tipo)
    API-->>App: 200 {precio_estimado, precio_min, precio_max, coincidencia} o 404
    App->>U: Precio y rango (nota si es "precio de referencia")

    App->>API: GET /revision?marca&modelo&anio
    API->>G: prompt de texto con el vehículo delimitado como dato
    G-->>API: {fallas_comunes, revisar_primero}
    API->>API: Valida el esquema y descarta ítems que mencionen precios o dinero
    API-->>App: 200 {…, fuente: "meta" | "generico"} (siempre 200)
    App->>U: Fallas comunes y qué revisar primero · botón Volver
```

## Flujo 2 — Pipeline de ML (Azure, cada día a las 03:00 hora de Bolivia)

```mermaid
sequenceDiagram
    autonumber
    participant J as Container Apps Job job-reentreno
    participant D as DagsHub (DVC + MLflow)
    participant B as Blob Storage (precalc/)
    participant F as Function func-valorauto-precios
    participant API as API Express

    J->>D: lee el puntero vehicles_clean.csv.dvc (md5)
    J->>B: lee estado.json (último hash entrenado)
    alt mismo hash
        J->>J: FIN resultado=sin_cambios (~35 s)
    else hash nuevo
        J->>B: baja el paquete del pipeline
        J->>D: dvc pull · entrena XGBoost · registra vN → Production
        J->>J: genera precalc.db y valida que tenga filas
        J->>B: sube precalc.db + precalc.json, y al final estado.json
    end
    Note over J: Si algo falla: log "[reentreno] FALLO" y correo de alerta; estado.json no cambia
    API->>F: GET /api/precio (si PRECIOS_API_URL está definida)
    F->>B: revisa el etag (como mucho 1 vez/min) y baja la base nueva
    F-->>API: precio estimado / 404 sin precalcular
```

A demanda, en local, sigue funcionando `docker compose run --rm training python3 -m scripts.sync_dagshub_model`. Ese comando regenera `data/precalc.db`, que el API usa cuando no hay `PRECIOS_API_URL`.

## Detalles

- **Tasación (síncrona):** el precio no lo calcula un modelo en vivo: sale de `precalc.db` (ADR-0003, ADR-0004). Meta identifica el auto y genera el texto de la revisión; solo si el modelo no está en la base da una estimación de respaldo, marcada como `coincidencia: "meta"` (ADR-0013). Si falla, el usuario sigue con "Ingresar datos" y la revisión cae al checklist genérico.
- **Pipeline (asíncrono):** corre en Azure cada día a las 07:00 UTC y solo reentrena si cambió el hash del dataset en DagsHub. La API de precios en Azure toma la base nueva sin reiniciar. Ver ADR-0014.
