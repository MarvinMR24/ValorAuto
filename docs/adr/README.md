# Architecture Decision Records — ValorAuto

Registro de decisiones técnicas del proyecto, con las alternativas descartadas y por qué se descartaron.

| ADR | Decisión | Estado |
|---|---|---|
| [0001](0001-backend-nodejs-express.md) | Backend en Node.js + Express (no FastAPI) | Aceptada |
| [0002](0002-frontend-react-native-expo.md) | Frontend en React Native + Expo (no Streamlit) | Aceptada |
| [0003](0003-precalculo-nocturno-vs-tiempo-real.md) | Precálculo nocturno de precios (no cálculo en vivo) | Aceptada |
| [0004](0004-gemini-vision-vs-modelo-propio.md) | Gemini solo como componente de visión (no como modelo de precio) | Aceptada |
| [0005](0005-mlflow-tracking-model-registry.md) | MLflow para tracking de experimentos y Model Registry | Aceptada |
| [0006](0006-dvc-dagshub-versionamiento-datos.md) | DVC + DagsHub para versionamiento del dataset | Aceptada |
| [0007](0007-sqlite-lectura-rapida.md) | SQLite como base de lectura rápida del precálculo (no Redis, por ahora) | Aceptada |
| [0008](0008-separacion-componentes-notebooks-delgados.md) | Separación código/orquestación: componentes en `src/`, notebooks delgados en `notebooks/` | Aceptada |
| [0009](0009-features-condition-cylinders-size.md) | Agregar `condition`, `cylinders` y `size` como features del modelo (validado empíricamente) | Aceptada |
| [0010](0010-model-base-feature-y-busqueda-por-modelo.md) | `model_base` como feature y clave de búsqueda del precálculo; piso de precio de 500 USD | Aceptada |
| [0011](0011-gemini-checklist-inspeccion.md) | Gemini también genera el checklist de inspección (texto, nunca precios), con respaldo genérico | Aceptada |
| [0012](0012-exclusion-rag-y-agentes.md) | Exclusión de RAG y de agentes autónomos en el MVP | Aceptada |
| [0013](0013-meta-muse-spark-y-login-supabase.md) | Meta (Muse Spark) reemplaza a Gemini como proveedor de IA; login con Google vía Supabase Auth | Aceptada |
| [0014](0014-azure-reentreno-y-api-precios.md) | Reentrenamiento nocturno (Container Apps Job) y API de precios (Azure Function) en Azure, con alertas por correo | Aceptada |
| [0015](0015-backend-express-en-azure.md) | Backend Express en Azure Container Apps (escala a cero, sin registro de imágenes) | Aceptada |
