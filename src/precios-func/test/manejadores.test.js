import { describe, expect, test } from 'bun:test';
import { manejarCatalogo, manejarPrecio, manejarSalud } from '../src/manejadores.js';

const RESULTADO = { precio_estimado: 13400, precio_min: 9622, precio_max: 17178, rango_km: 100000, coincidencia: 'modelo' };

function servicioFalso(resultado = RESULTADO) {
  const llamadas = [];
  return {
    llamadas,
    queryPrice: async (p) => {
      llamadas.push(p);
      return resultado;
    },
    getCatalog: async () => ({ marcas: ['toyota'], modelos: { toyota: ['corolla'] }, anio_min: 1990, anio_max: 2021 }),
  };
}

const params = (o) => new URLSearchParams(o);

describe('GET /api/precio', () => {
  test('precio válido devuelve 200 con el resultado de queryPrice', async () => {
    const s = servicioFalso();
    const r = await manejarPrecio(params({ marca: 'toyota', modelo: 'corolla', anio: '2015', km: '85000', tipo: 'sedan' }), async () => s);
    expect(r.status).toBe(200);
    expect(r.jsonBody).toEqual(RESULTADO);
    expect(s.llamadas[0]).toEqual({ manufacturer: 'toyota', model: 'corolla', year: 2015, type: 'sedan', odometer: 85000 });
  });

  test('sin modelo ni tipo pasa null', async () => {
    const s = servicioFalso();
    await manejarPrecio(params({ marca: 'toyota', anio: '2015', km: '0' }), async () => s);
    expect(s.llamadas[0]).toEqual({ manufacturer: 'toyota', model: null, year: 2015, type: null, odometer: 0 });
  });

  test('sin combinación devuelve 404 combinacion_no_precalculada', async () => {
    const r = await manejarPrecio(params({ marca: 'toyota', anio: '1950', km: '1000' }), async () => servicioFalso(null));
    expect(r.status).toBe(404);
    expect(r.jsonBody.error).toBe('combinacion_no_precalculada');
  });

  test('km no numérico devuelve 400 datos_invalidos', async () => {
    const r = await manejarPrecio(params({ marca: 'toyota', anio: '2015', km: 'mucho' }), async () => servicioFalso());
    expect(r.status).toBe(400);
    expect(r.jsonBody.error).toBe('datos_invalidos');
  });

  test('sin marca devuelve 400 datos_invalidos', async () => {
    const r = await manejarPrecio(params({ anio: '2015', km: '1000' }), async () => servicioFalso());
    expect(r.status).toBe(400);
  });

  test('sin base disponible devuelve 503', async () => {
    const r = await manejarPrecio(params({ marca: 'toyota', anio: '2015', km: '1000' }), async () => null);
    expect(r.status).toBe(503);
    expect(r.jsonBody.error).toBe('base_no_disponible');
  });
});

describe('GET /api/catalogo y /api/salud', () => {
  test('catálogo devuelve 200 con getCatalog', async () => {
    const r = await manejarCatalogo(async () => servicioFalso());
    expect(r.status).toBe(200);
    expect(r.jsonBody.marcas).toEqual(['toyota']);
  });

  test('salud sin base devuelve 503', async () => {
    const r = await manejarSalud(async () => null, () => null);
    expect(r.status).toBe(503);
  });

  test('salud con base devuelve versión, filas y etag', async () => {
    const info = { etag: '"0x1"', version: '2026-12-16T07:20:00+00:00', filas: 80520 };
    const r = await manejarSalud(async () => servicioFalso(), () => info);
    expect(r.status).toBe(200);
    expect(r.jsonBody).toEqual({ estado: 'ok', base: info });
  });
});
