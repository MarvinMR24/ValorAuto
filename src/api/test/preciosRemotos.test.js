import { beforeAll, describe, expect, it } from 'bun:test';
import { PreciosRemotosService } from '../services/preciosRemotos.service.js';
import { servicioPrecios } from '../services/servicioPrecios.js';
import { sqliteService } from '../services/sqlite.service.js';
import { pricingService } from '../services/pricingService.js';
import { server } from '../index.js';

const URL_API = 'https://func-valorauto-precios.azurewebsites.net';
const RESULTADO = { precio_estimado: 13400, precio_min: 9622, precio_max: 17178, rango_km: 100000, coincidencia: 'modelo' };

function fetchFalso(respuestas, pedidos = []) {
  return async (url, opciones = {}) => {
    pedidos.push({ url: new URL(url), opciones });
    const r = respuestas(new URL(url));
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body };
  };
}

const crear = (fetchImpl, timeoutMs = 5000) =>
  new PreciosRemotosService({ url: URL_API, clave: 'clave-funcion', timeoutMs, fetchImpl });

describe('PreciosRemotosService (API de precios en Azure)', () => {
  it('queryPrice arma la URL con marca, modelo, anio, km, tipo y la clave', async () => {
    const pedidos = [];
    const s = crear(fetchFalso(() => ({ status: 200, body: RESULTADO }), pedidos));
    const r = await s.queryPrice({ manufacturer: 'toyota', model: 'corolla', year: 2015, type: 'sedan', odometer: 85000 });
    expect(r).toEqual(RESULTADO);
    const { url, opciones } = pedidos[0];
    expect(url.origin + url.pathname).toBe(`${URL_API}/api/precio`);
    expect(Object.fromEntries(url.searchParams)).toEqual({ marca: 'toyota', modelo: 'corolla', anio: '2015', km: '85000', tipo: 'sedan' });
    expect(opciones.headers['x-functions-key']).toBe('clave-funcion');
  });

  it('sin modelo ni tipo no los manda', async () => {
    const pedidos = [];
    await crear(fetchFalso(() => ({ status: 200, body: RESULTADO }), pedidos)).queryPrice({
      manufacturer: 'toyota', model: '', year: 2015, type: null, odometer: 0,
    });
    expect(Object.fromEntries(pedidos[0].url.searchParams)).toEqual({ marca: 'toyota', anio: '2015', km: '0' });
  });

  it('404 de la API se traduce en null', async () => {
    const s = crear(fetchFalso(() => ({ status: 404, body: { error: 'combinacion_no_precalculada' } })));
    expect(await s.queryPrice({ manufacturer: 'toyota', year: 1950, odometer: 1000 })).toBeNull();
  });

  it('si la API de precios no responde, queryPrice lanza error con status 503', async () => {
    const colgado = (url, { signal }) =>
      new Promise((_, rechazar) => signal.addEventListener('abort', () => rechazar(new DOMException('timeout', 'TimeoutError'))));
    const s = crear(colgado, 20);
    const err = await s.queryPrice({ manufacturer: 'toyota', year: 2015, odometer: 1000 }).catch((e) => e);
    expect(err.statusCode).toBe(503);
  });

  it('un 500 de la API también se informa como 503', async () => {
    const s = crear(fetchFalso(() => ({ status: 500, body: {} })));
    const err = await s.queryPrice({ manufacturer: 'toyota', year: 2015, odometer: 1000 }).catch((e) => e);
    expect(err.statusCode).toBe(503);
  });

  it('getCatalog devuelve el JSON de /api/catalogo', async () => {
    const catalogo = { marcas: ['toyota'], modelos: {}, anio_min: 1990, anio_max: 2021 };
    const pedidos = [];
    expect(await crear(fetchFalso(() => ({ status: 200, body: catalogo }), pedidos)).getCatalog()).toEqual(catalogo);
    expect(pedidos[0].url.pathname).toBe('/api/catalogo');
  });

  it('checkHealth informa la base de Azure', async () => {
    const base = { etag: '"0x1"', version: '2026-12-16T07:20:00+00:00', filas: 80520 };
    const salud = await crear(fetchFalso(() => ({ status: 200, body: { estado: 'ok', base } }))).checkHealth();
    expect(salud).toMatchObject({ status: 'connected', fuente: 'azure', totalCombinations: 80520, base });
  });

  it('discretizeOdometer usa los mismos rangos que la base local', () => {
    const s = crear(fetchFalso(() => ({ status: 200, body: {} })));
    for (const km of [0, 30000, 85000, 140000, 900000]) {
      expect(s.discretizeOdometer(km)).toBe(sqliteService.discretizeOdometer(km));
    }
  });

  it('sin PRECIOS_API_URL, servicioPrecios es el SQLite local', () => {
    expect(servicioPrecios).toBe(sqliteService);
  });
});

describe('Express con la API de precios caída', () => {
  beforeAll(async () => {
    if (!server.listening) await new Promise((r) => server.once('listening', r));
  });

  it('POST /tasacion/datos responde 503 precios_no_disponible', async () => {
    const original = pricingService.sqliteService;
    pricingService.sqliteService = {
      ...original,
      discretizeOdometer: (km) => original.discretizeOdometer(km),
      queryPrice: async () => {
        throw Object.assign(new Error('API de precios no responde'), { statusCode: 503 });
      },
    };
    try {
      const res = await fetch('http://localhost:3000/tasacion/datos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ marca: 'toyota', modelo: 'corolla', anio: 2015, kilometraje: 85000 }),
      });
      expect(res.status).toBe(503);
      expect((await res.json()).error).toBe('precios_no_disponible');
    } finally {
      pricingService.sqliteService = original;
    }
  });
});
