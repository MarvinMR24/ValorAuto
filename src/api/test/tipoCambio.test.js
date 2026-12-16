import { describe, expect, it } from 'bun:test';
import { TipoCambioService } from '../services/tipoCambio.service.js';

// fetch simulado: cada URL responde lo que diga el mapa (o falla si no está)
function fetchFalso(respuestas, llamadas = []) {
  return async (url) => {
    llamadas.push(url);
    const r = respuestas[url];
    if (r instanceof Error) throw r;
    if (!r) return { ok: false, status: 503, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => r };
  };
}

const DOLAR_API = 'https://bo.dolarapi.com/v1/dolares/oficial';
const ER_API = 'https://open.er-api.com/v6/latest/USD';

describe('TipoCambioService - dólar en bolivianos', () => {
  it('usa el dólar oficial de DolarApi (venta)', async () => {
    const servicio = new TipoCambioService({
      habilitado: true,
      fetchImpl: fetchFalso({
        [DOLAR_API]: { compra: 11.91, venta: 11.91, fechaActualizacion: '2026-12-14T00:00:00.000Z' },
      }),
    });
    const tc = await servicio.obtener();
    expect(tc.bs_por_usd).toBe(11.91);
    expect(tc.fuente).toContain('DolarApi');
    expect(tc.fecha).toBe('2026-12-14T00:00:00.000Z');
  });

  it('cae al respaldo si DolarApi no responde', async () => {
    const servicio = new TipoCambioService({
      habilitado: true,
      fetchImpl: fetchFalso({
        [DOLAR_API]: new TypeError('fetch failed'),
        [ER_API]: { rates: { BOB: 12.05 }, time_last_update_utc: 'Mon, 14 Dec 2026 00:02:31 +0000' },
      }),
    });
    const tc = await servicio.obtener();
    expect(tc.bs_por_usd).toBe(12.05);
    expect(tc.fuente).toBe('ExchangeRate-API');
  });

  it('descarta valores absurdos y devuelve null si ninguna fuente sirve', async () => {
    const servicio = new TipoCambioService({
      habilitado: true,
      fetchImpl: fetchFalso({ [DOLAR_API]: { venta: 0 }, [ER_API]: { rates: {} } }),
    });
    expect(await servicio.obtener()).toBeNull();
  });

  it('guarda el valor en caché y no vuelve a consultar dentro del TTL', async () => {
    const llamadas = [];
    const servicio = new TipoCambioService({
      habilitado: true,
      ttlMs: 60_000,
      fetchImpl: fetchFalso({ [DOLAR_API]: { venta: 11.91 } }, llamadas),
    });
    await servicio.obtener();
    await servicio.obtener();
    expect(llamadas.length).toBe(1);
  });

  it('si la consulta falla después, devuelve el último valor conocido', async () => {
    let caido = false;
    const servicio = new TipoCambioService({
      habilitado: true,
      ttlMs: 0,
      fetchImpl: async (url) => {
        if (caido) throw new TypeError('sin red');
        return { ok: true, json: async () => (url === DOLAR_API ? { venta: 11.91 } : {}) };
      },
    });
    await servicio.obtener();
    caido = true;
    expect((await servicio.obtener()).bs_por_usd).toBe(11.91);
  });

  it('deshabilitado no consulta nada', async () => {
    const llamadas = [];
    const servicio = new TipoCambioService({ habilitado: false, fetchImpl: fetchFalso({}, llamadas) });
    expect(await servicio.obtener()).toBeNull();
    expect(llamadas.length).toBe(0);
  });

  it('convierte US$ a Bs redondeando', () => {
    expect(TipoCambioService.aBolivianos(13400, 11.91)).toBe(159594);
    expect(TipoCambioService.aBolivianos(0, 11.91)).toBe(0);
  });
});
