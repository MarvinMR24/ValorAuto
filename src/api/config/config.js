import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Intentar cargar .env desde src/api/.env y luego desde la raíz del repositorio
const localEnvPath = path.resolve(__dirname, '..', '.env');
const rootEnvPath = path.resolve(__dirname, '..', '..', '..', '.env');

if (fs.existsSync(localEnvPath)) {
  dotenv.config({ path: localEnvPath });
} else if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
} else {
  dotenv.config();
}

// Resolver ruta absoluta para data/precalc.db
const defaultDbPath = path.resolve(__dirname, '..', '..', '..', 'data', 'precalc.db');
const resolvedDbPath = process.env.DB_PATH
  ? path.isAbsolute(process.env.DB_PATH)
    ? process.env.DB_PATH
    : path.resolve(__dirname, '..', process.env.DB_PATH)
  : defaultDbPath;

/**
 * `TRUST_PROXY`: cuántos proxies hay delante del API. En Azure Container Apps es 1, para
 * que el límite por IP use la IP real del cliente. Sin la variable no se confía en ninguno.
 */
export function leerTrustProxy(valor) {
  if (!valor) return false;
  const saltos = Number(valor);
  return Number.isInteger(saltos) && saltos >= 0 ? saltos : false;
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),
  trustProxy: leerTrustProxy(process.env.TRUST_PROXY),
  // Meta Model API (Muse Spark), ADR-0013. Compatible con Chat Completions.
  meta: {
    apiKey: process.env.META_API_KEY || '',
    baseUrl: (process.env.META_BASE_URL || 'https://api.meta.ai/v1').replace(/\/$/, ''),
    model: process.env.META_MODEL || 'muse-spark-1.3',
    // Modelo alternativo cuando el principal responde 429/5xx
    fallbackModel: process.env.META_FALLBACK_MODEL || 'muse-spark-1.2',
    // "minimal" baja la latencia de ~13 s a ~3,5 s con el mismo resultado (medido con la foto del Corolla 2015)
    reasoningEffort: process.env.META_REASONING_EFFORT || 'minimal',
    confidenceThreshold: parseFloat(process.env.VISION_CONFIDENCE_THRESHOLD || '0.6'),
    timeoutMs: parseInt(process.env.VISION_TIMEOUT_MS || '25000', 10),
  },
  // Login con Google vía Supabase Auth: el backend verifica el JWT de la sesión con
  // las claves públicas del proyecto (JWKS, ES256). AUTH_REQUIRED=false lo desactiva (solo pruebas).
  auth: {
    supabaseUrl: (process.env.SUPABASE_URL || '').replace(/\/$/, ''),
    required: process.env.AUTH_REQUIRED !== 'false',
  },
  database: {
    path: resolvedDbPath,
    tableName: 'precalculated_prices',
    odometerRanges: [10000, 50000, 100000, 150000, 200000],
  },
  model: {
    // MAE del modelo con el que se generó precalc.db (XGBoost v3 + model_base, ADR-0010;
    // scripts/recalc_precalc_db.py lo imprime). Ver docs/evidence/baseline-modelo.md
    baselineMae: parseFloat(process.env.BASELINE_MAE || '3243'),
  },
  upload: {
    maxFileSizeBytes: 5 * 1024 * 1024, // 5 MB según especificaciones de seguridad
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/jpg', 'image/webp'],
    // Optimización en el servidor antes de enviar la foto a la IA (rama sam): EXIF, 800 px, JPEG q75
    optimization: {
      enabled: process.env.IMAGE_OPTIMIZATION_ENABLED !== 'false',
      maxDimension: parseInt(process.env.IMAGE_MAX_DIMENSION || '800', 10),
      jpegQuality: parseInt(process.env.IMAGE_JPEG_QUALITY || '75', 10),
    },
  },
  // API de precios en Azure (ADR-0014). Sin URL se usa la precalc.db local.
  preciosApi: {
    url: process.env.PRECIOS_API_URL || '',
    clave: process.env.PRECIOS_API_KEY || '',
    timeoutMs: parseInt(process.env.PRECIOS_API_TIMEOUT_MS || '5000', 10),
  },
  // Precio en bolivianos: dólar oficial del día (services/tipoCambio.service.js)
  tipoCambio: {
    habilitado: process.env.TIPO_CAMBIO_HABILITADO !== 'false',
    ttlMs: parseInt(process.env.TIPO_CAMBIO_TTL_MS || String(60 * 60 * 1000), 10), // 1 hora
    timeoutMs: parseInt(process.env.TIPO_CAMBIO_TIMEOUT_MS || '4000', 10),
  },
  odometer: {
    min: 0,
    max: 500000, // Máximo 500,000 km
  },
  rateLimit: {
    windowMs: 60 * 1000, // 1 minuto
    max: 10, // Máximo 10 peticiones por minuto por IP
  },
  cache: {
    maxItems: 500,
    ttlMs: 24 * 60 * 60 * 1000, // 24 horas
  },
};
