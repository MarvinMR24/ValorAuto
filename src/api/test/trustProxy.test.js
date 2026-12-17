/**
 * Detrás del proxy de Azure Container Apps todas las peticiones llegan desde la IP del
 * proxy: sin `trust proxy` el límite de 10 tasaciones/min sería uno solo para todos.
 */
import { describe, expect, it } from 'bun:test';
import { leerTrustProxy } from '../config/config.js';
import { app } from '../index.js';

describe('TRUST_PROXY', () => {
  it('sin la variable no confía en ningún proxy (local y docker compose)', () => {
    expect(leerTrustProxy(undefined)).toBe(false);
    expect(leerTrustProxy('')).toBe(false);
  });

  it('con un número confía en esa cantidad de saltos', () => {
    expect(leerTrustProxy('1')).toBe(1);
  });

  it('la app usa el valor de la configuración', () => {
    expect(app.get('trust proxy')).toBe(leerTrustProxy(process.env.TRUST_PROXY));
  });
});
