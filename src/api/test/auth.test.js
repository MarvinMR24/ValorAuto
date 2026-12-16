/**
 * Sesión obligatoria (login con Google vía Supabase Auth): las rutas de la API exigen
 * un JWT válido de Supabase; /health queda abierto. Se usan claves ES256 generadas
 * localmente en lugar de las claves públicas reales del proyecto.
 */
import { describe, expect, it, beforeAll, afterAll } from 'bun:test';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { config } from '../config/config.js';
import { configurarClavesAuth } from '../middlewares/auth.middleware.js';
import { server } from '../index.js';

const BASE = 'http://localhost:3000';
const ISSUER = `${config.auth.supabaseUrl}/auth/v1`;

describe('Sesión obligatoria (Supabase Auth)', () => {
  let privada;
  let otraPrivada;

  const firmar = (clave, { issuer = ISSUER, audience = 'authenticated', expira = '1h', ...claims } = {}) =>
    new SignJWT({
      email: 'ana@ejemplo.com',
      user_metadata: { full_name: 'Ana Pérez' },
      ...claims,
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'clave-prueba' })
      .setSubject('usuario-123')
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(expira)
      .sign(clave);

  const catalogo = (token) =>
    fetch(`${BASE}/catalogo`, token ? { headers: { Authorization: `Bearer ${token}` } } : {});

  beforeAll(async () => {
    if (!server.listening) {
      await new Promise((resolve) => server.once('listening', resolve));
    }
    const par = await generateKeyPair('ES256');
    privada = par.privateKey;
    otraPrivada = (await generateKeyPair('ES256')).privateKey;
    const jwk = { ...(await exportJWK(par.publicKey)), kid: 'clave-prueba', alg: 'ES256' };
    configurarClavesAuth(createLocalJWKSet({ keys: [jwk] }));
    config.auth.required = true;
  });

  afterAll(() => {
    config.auth.required = false;
  });

  it('debe responder 401 no_autenticado sin token', async () => {
    const res = await catalogo();
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('no_autenticado');
  });

  it('debe dejar pasar con un token válido de Supabase', async () => {
    const res = await catalogo(await firmar(privada));
    expect(res.status).toBe(200);
  });

  it('debe rechazar un token firmado con otra clave', async () => {
    const res = await catalogo(await firmar(otraPrivada));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('sesion_invalida');
  });

  it('debe rechazar un token vencido', async () => {
    const res = await catalogo(await firmar(privada, { expira: '-1m' }));
    expect(res.status).toBe(401);
  });

  it('debe rechazar un token de otro proyecto (issuer distinto)', async () => {
    const res = await catalogo(await firmar(privada, { issuer: 'https://otro.supabase.co/auth/v1' }));
    expect(res.status).toBe(401);
  });

  it('debe rechazar un token sin audience "authenticated" (ej. clave anon)', async () => {
    const res = await catalogo(await firmar(privada, { audience: 'anon' }));
    expect(res.status).toBe(401);
  });

  it('GET /health debe seguir abierto sin token', async () => {
    const res = await fetch(`${BASE}/health`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.auth.required).toBe(true);
    expect(data.metaApi).toBeDefined();
  });
});
