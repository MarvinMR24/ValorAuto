import { createRemoteJWKSet, jwtVerify } from 'jose';
import { config } from '../config/config.js';
import { logger } from '../utils/logger.js';

/**
 * Exige una sesión válida de Supabase Auth (login con Google) en las rutas de la API.
 *
 * La app envía `Authorization: Bearer <access_token>` de Supabase. El token se verifica
 * localmente con las claves públicas del proyecto (JWKS, ES256), sin llamar a Supabase en
 * cada request. Solo se usa para saber quién entra y medir el tráfico: cada acceso queda
 * en el log con el email del usuario.
 */

let claves = config.auth.supabaseUrl
  ? createRemoteJWKSet(new URL(`${config.auth.supabaseUrl}/auth/v1/.well-known/jwks.json`))
  : null;

/** Reemplaza las claves de verificación (solo pruebas: claves generadas localmente). */
export function configurarClavesAuth(nuevasClaves) {
  claves = nuevasClaves;
}

const nombreDe = (payload) =>
  payload.user_metadata?.full_name || payload.user_metadata?.name || payload.email || payload.sub;

export async function requireAuth(req, res, next) {
  if (!config.auth.required) return next();

  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ error: 'no_autenticado', message: 'Inicia sesión para usar ValorAuto.' });
  }

  if (!claves) {
    logger.error('[Auth] SUPABASE_URL no está configurada: no se pueden verificar sesiones');
    return res.status(503).json({ error: 'auth_no_disponible', message: 'El inicio de sesión no está configurado en el servidor.' });
  }

  try {
    const { payload } = await jwtVerify(token, claves, {
      issuer: `${config.auth.supabaseUrl}/auth/v1`,
      audience: 'authenticated',
    });
    req.user = { id: payload.sub, email: payload.email ?? null, nombre: nombreDe(payload) };
    logger.info({ usuario: req.user.email, ruta: `${req.method} ${req.path}` }, '[Auth] Acceso');
    return next();
  } catch (err) {
    logger.warn({ error: err.code || err.message }, '[Auth] Sesión rechazada');
    return res.status(401).json({ error: 'sesion_invalida', message: 'Tu sesión expiró. Vuelve a iniciar sesión.' });
  }
}

export default requireAuth;
