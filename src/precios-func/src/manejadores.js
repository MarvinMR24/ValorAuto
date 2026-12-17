/**
 * Lógica de las rutas de la API de precios, sin dependencias de Azure (testeable).
 * `obtenerServicio()` devuelve un SqlitePrecalcService (src/api/services/sqlite.service.js)
 * sobre la última precalc.db publicada, o null si todavía no hay base.
 */

const respuesta = (status, jsonBody) => ({ status, jsonBody });

const entero = (valor) => {
  if (valor === null || valor === undefined || String(valor).trim() === '') return null;
  const n = Number(valor);
  return Number.isInteger(n) ? n : null;
};

/** GET /api/precio?marca&modelo&anio&km[&tipo] */
export async function manejarPrecio(params, obtenerServicio) {
  const marca = (params.get('marca') || '').trim();
  const anio = entero(params.get('anio'));
  const km = entero(params.get('km'));
  if (!marca || anio === null || km === null || km < 0) {
    return respuesta(400, { error: 'datos_invalidos', message: 'Se requieren marca, anio y km numéricos.' });
  }

  const servicio = await obtenerServicio();
  if (!servicio) return respuesta(503, { error: 'base_no_disponible' });

  const resultado = await servicio.queryPrice({
    manufacturer: marca,
    model: (params.get('modelo') || '').trim() || null,
    year: anio,
    type: (params.get('tipo') || '').trim() || null,
    odometer: km,
  });
  if (!resultado) return respuesta(404, { error: 'combinacion_no_precalculada' });
  return respuesta(200, resultado);
}

/** GET /api/catalogo */
export async function manejarCatalogo(obtenerServicio) {
  const servicio = await obtenerServicio();
  if (!servicio) return respuesta(503, { error: 'base_no_disponible' });
  return respuesta(200, await servicio.getCatalog());
}

/** GET /api/salud */
export async function manejarSalud(obtenerServicio, info) {
  const servicio = await obtenerServicio();
  const base = info();
  if (!servicio || !base) return respuesta(503, { estado: 'sin_base' });
  return respuesta(200, { estado: 'ok', base });
}
