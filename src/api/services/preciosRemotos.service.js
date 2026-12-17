import { config } from '../config/config.js';

/**
 * Cliente de la API de precios en Azure (src/precios-func, ADR-0014). Misma interfaz
 * que SqlitePrecalcService, así pricingService y el catálogo no cambian: la búsqueda
 * es la misma, solo que corre en la Function sobre la precalc.db publicada en Blob.
 *
 * La clave de la Function va en la cabecera x-functions-key (no en la URL, que se loguea).
 * Si la API no responde o falla, se lanza un error con statusCode 503: la tasación
 * responde 503 precios_no_disponible en vez de un 404 o una estimación engañosa.
 */
export class PreciosRemotosService {
  constructor({ url, clave, timeoutMs = 5000, fetchImpl = (...a) => fetch(...a) }) {
    this.url = url.replace(/\/+$/, '');
    this.clave = clave;
    this.timeoutMs = timeoutMs;
    this.fetch = fetchImpl;
    this.odometerRanges = config.database.odometerRanges;
  }

  async _pedir(ruta, params = {}) {
    const url = new URL(`${this.url}/api/${ruta}`);
    for (const [k, v] of Object.entries(params)) {
      if (v !== null && v !== undefined && v !== '') url.searchParams.set(k, String(v));
    }
    let res;
    try {
      res = await this.fetch(url, {
        headers: { 'x-functions-key': this.clave, accept: 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      throw Object.assign(new Error(`API de precios no responde: ${err.message}`), { statusCode: 503 });
    }
    if (res.status === 404) return null;
    if (!res.ok) throw Object.assign(new Error(`API de precios respondió ${res.status}`), { statusCode: 503 });
    return res.json();
  }

  queryPrice({ manufacturer, model = null, year, type = null, odometer }) {
    return this._pedir('precio', { marca: manufacturer, modelo: model, anio: year, km: odometer, tipo: type });
  }

  getCatalog() {
    return this._pedir('catalogo');
  }

  async checkHealth() {
    try {
      const salud = await this._pedir('salud');
      return { status: 'connected', fuente: 'azure', url: this.url, totalCombinations: salud?.base?.filas ?? null, base: salud?.base };
    } catch (err) {
      return { status: 'disconnected', fuente: 'azure', url: this.url, error: err.message };
    }
  }

  /** Mismos rangos que la base local (src/pipeline/config.py), sin ir a la red. */
  discretizeOdometer(km) {
    if (typeof km !== 'number' || Number.isNaN(km)) return 100000;
    return this.odometerRanges.reduce((prev, curr) => (Math.abs(curr - km) < Math.abs(prev - km) ? curr : prev));
  }
}
