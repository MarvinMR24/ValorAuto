# Evaluación del componente de visión — golden set

**Fecha:** 2026-12-15 · **Endpoint:** `POST /identificar` (Meta Muse Spark con modelo de respaldo, imagen optimizada a 800 px) · **Golden set:** 28 fotos de Wikimedia Commons con licencia libre, una por cada uno de los modelos más publicados del dataset, etiquetadas por el año-modelo del título y revisadas a ojo ([`tests/golden_set/golden_set.csv`](../../tests/golden_set/golden_set.csv)). Responde al riesgo R21.

Reproducir: `AUTH_REQUIRED=false docker compose up -d api` y luego `docker compose --profile tools run --rm test-ml python tests/golden_set/evaluar_golden_set.py`

## Métricas

| Métrica | Resultado | Qué significa |
|---|---|---|
| Respuestas 200 | 28/28 (100.0 %) | Meta respondió con un vehículo sobre el umbral de confianza |
| 422 (no identificado) | 0/28 | Confianza < 0.6 o respuesta fuera de esquema |
| 503 (Meta no disponible) | 0/28 | Saturación aun con el modelo de respaldo |
| **Marca correcta** | 28/28 (100.0 %) | |
| **Marca + modelo correctos** | 28/28 (100.0 %) | Con la misma normalización que la búsqueda de precio (`model_base`) |
| Año exacto (con marca+modelo ok) | 18/28 (64.3 %) | |
| Año ±1 | 21/28 (75.0 %) | Misma generación en casi todos los casos |
| Año ±2 | 26/28 (92.9 %) | |
| **Clave de tasación correcta** (marca + modelo + año ±1) | 21/28 (75.0 %) | El precio habría salido de la fila correcta sin que el usuario corrija nada |
| Confianza media en aciertos / fallos | 0.949 / 0.939 | ¿La confianza separa aciertos de errores? |
| Fallos con confianza ≥ 0.6 | 7 | Errores que el umbral no detiene: por eso el formulario es editable |
| Latencia p50 / p95 | 3.0 s / 4.22 s | Solo respuestas 200, red local |

## Resultado por foto

| Foto | Esperado | Obtenido | Conf. | Δ año | Clave ok | s |
|---|---|---|---|---|---|---|
| `ford_f-150_2018.jpg` | ford f-150 2018 | ford f-150 2018 | 0.95 | 0 | ✅ | 2.46 |
| `chevrolet_silverado_2019.jpg` | chevrolet silverado 2019 | chevrolet silverado 2019 | 0.95 | 0 | ✅ | 2.91 |
| `jeep_wrangler_2017.jpg` | jeep wrangler 2017 | jeep wrangler 2015 | 0.95 | 2 | ❌ | 3.01 |
| `ram_1500_2019.jpg` | ram 1500 2019 | ram 1500 2019 | 0.95 | 0 | ✅ | 3.25 |
| `gmc_sierra_2019.jpg` | gmc sierra 2019 | gmc sierra 2019 | 0.95 | 0 | ✅ | 4.6 |
| `honda_accord_2007.jpg` | honda accord 2007 | honda accord 2004 | 0.92 | 3 | ❌ | 3.98 |
| `toyota_camry_2012.jpg` | toyota camry 2012 | toyota camry 2012 | 0.95 | 0 | ✅ | 3.46 |
| `honda_civic_2020.jpg` | honda civic 2020 | honda civic 2020 | 0.95 | 0 | ✅ | 3.23 |
| `jeep_grand-cherokee_2018.jpg` | jeep grand cherokee 2018 | jeep grand cherokee 2018 | 0.95 | 0 | ✅ | 4.22 |
| `nissan_altima_2008.jpg` | nissan altima 2008 | nissan altima 2008 | 0.95 | 0 | ✅ | 2.17 |
| `toyota_tacoma_2005.jpg` | toyota tacoma 2005 | toyota tacoma 2008 | 0.92 | 3 | ❌ | 3.29 |
| `toyota_corolla_2018.jpg` | toyota corolla 2018 | toyota corolla 2016 | 0.95 | 2 | ❌ | 3.16 |
| `ford_explorer_2020.jpg` | ford explorer 2020 | ford explorer 2020 | 0.95 | 0 | ✅ | 3.18 |
| `ford_mustang_2018.jpg` | ford mustang 2018 | ford mustang 2018 | 0.97 | 0 | ✅ | 2.74 |
| `ford_escape_2017.jpg` | ford escape 2017 | ford escape 2017 | 0.99 | 0 | ✅ | 2.19 |
| `ford_fusion_2020.jpg` | ford fusion 2020 | ford fusion 2018 | 0.95 | 2 | ❌ | 4.08 |
| `toyota_tundra_2017.jpg` | toyota tundra 2017 | toyota tundra 2015 | 0.95 | 2 | ❌ | 3.13 |
| `honda_cr-v_2018.jpg` | honda cr-v 2018 | honda cr-v 2018 | 0.95 | 0 | ✅ | 1.97 |
| `hyundai_sonata_2020.jpg` | hyundai sonata 2020 | hyundai sonata 2020 | 0.95 | 0 | ✅ | 2.7 |
| `chevrolet_cruze_2015.jpg` | chevrolet cruze 2015 | chevrolet cruze 2015 | 0.95 | 0 | ✅ | 2.98 |
| `ford_focus_2018.jpg` | ford focus 2018 | ford focus 2018 | 0.95 | 0 | ✅ | 2.35 |
| `chevrolet_malibu_2006.jpg` | chevrolet malibu 2006 | chevrolet malibu 2006 | 0.92 | 0 | ✅ | 2.42 |
| `volkswagen_jetta_2011.jpg` | volkswagen jetta 2011 | volkswagen jetta 2012 | 0.92 | 1 | ✅ | 2.6 |
| `honda_odyssey_2019.jpg` | honda odyssey 2019 | honda odyssey 2018 | 0.95 | 1 | ✅ | 2.1 |
| `toyota_4runner_2017.jpg` | toyota 4runner 2017 | toyota 4runner 2015 | 0.93 | 2 | ❌ | 3.26 |
| `dodge_grand-caravan_2013.jpg` | dodge grand caravan 2013 | dodge grand caravan 2012 | 0.92 | 1 | ✅ | 2.96 |
| `subaru_outback_2020.jpg` | subaru outback 2020 | subaru outback 2020 | 0.95 | 0 | ✅ | 2.66 |
| `chevrolet_tahoe_2015.jpg` | chevrolet tahoe 2015 | chevrolet tahoe 2015 | 0.95 | 0 | ✅ | 3.45 |

## Limitaciones de esta evaluación

- 28 fotos, una por modelo: sirve como referencia y para detectar regresiones, no para estimar la exactitud con precisión estadística.
- Son fotos de Commons, en general bien encuadradas y del mercado de EE. UU./Europa/Asia; fotos de celular en Bolivia (ángulos, luz, modelos locales) pueden rendir peor (R2).
- El modelo de Meta no es determinista: los números pueden variar algunos puntos entre corridas.
- Solo evalúa la identificación por foto. La revisión de fallas (`/revision`) se controla con validación de esquema y filtro de precios (`src/api/test/seguridad.test.js`), sin métrica de calidad del contenido.
