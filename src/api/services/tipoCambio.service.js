import { config } from '../config/config.js';
import { logger } from '../utils/logger.js';

/**
 * Tipo de cambio del dólar en bolivianos (Bs por US$) para mostrar los precios del
 * precálculo también en Bs.
 *
 * Fuente principal: DolarApi Bolivia, dólar oficial (se actualiza a diario).
 * Respaldo: ExchangeRate-API. El valor se guarda en memoria `ttlMs`; si todas las
 * fuentes fallan se devuelve el último valor obtenido y, si nunca hubo uno, null
 * (la tasación se responde igual, solo en US$). Nunca lanza.
 */

const FUENTES = [
  {
    nombre: 'DolarApi Bolivia (dólar oficial)',
    url: 'https://bo.dolarapi.com/v1/dolares/oficial',
    leer: (d) => ({ valor: Number(d?.venta), fecha: d?.fechaActualizacion ?? null }),
  },
  {
    nombre: 'ExchangeRate-API',
    url: 'https://open.er-api.com/v6/latest/USD',
    leer: (d) => ({
      valor: Number(d?.rates?.BOB),
      fecha: d?.time_last_update_utc ? new Date(d.time_last_update_utc).toISOString() : null,
    }),
  },
];

// Rango de cordura: descarta respuestas rotas (0, null, valores absurdos)
const valorValido = (v) => Number.isFinite(v) && v > 1 && v < 100;

export class TipoCambioService {
  constructor({
    habilitado = config.tipoCambio.habilitado,
    ttlMs = config.tipoCambio.ttlMs,
    timeoutMs = config.tipoCambio.timeoutMs,
    fetchImpl = (...args) => fetch(...args),
    fuentes = FUENTES,
  } = {}) {
    this.habilitado = habilitado;
    this.ttlMs = ttlMs;
    this.timeoutMs = timeoutMs;
    this.fetch = fetchImpl;
    this.fuentes = fuentes;
    this.ultimo = null; // { bs_por_usd, fuente, fecha, obtenidoEn }
    this.pendiente = null;
  }

  /** @returns {Promise<{ bs_por_usd: number, fuente: string, fecha: string | null } | null>} */
  async obtener() {
    if (!this.habilitado) return null;
    if (this.ultimo && Date.now() - this.ultimo.obtenidoEn < this.ttlMs) return this._publico(this.ultimo);

    // Una sola consulta a la vez aunque lleguen varias tasaciones juntas
    this.pendiente ??= this._consultar().finally(() => {
      this.pendiente = null;
    });
    const nuevo = await this.pendiente;
    if (nuevo) return this._publico(nuevo);
    return this.ultimo ? this._publico(this.ultimo) : null;
  }

  /** Convierte un monto en US$ a Bs, redondeado a entero. */
  static aBolivianos(usd, bsPorUsd) {
    return Math.round(Number(usd) * bsPorUsd);
  }

  async _consultar() {
    for (const fuente of this.fuentes) {
      try {
        const res = await this.fetch(fuente.url, { signal: AbortSignal.timeout(this.timeoutMs) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { valor, fecha } = fuente.leer(await res.json());
        if (!valorValido(valor)) throw new Error(`valor fuera de rango: ${valor}`);
        this.ultimo = { bs_por_usd: valor, fuente: fuente.nombre, fecha, obtenidoEn: Date.now() };
        logger.info({ bs_por_usd: valor, fuente: fuente.nombre }, '[TipoCambio] Tipo de cambio actualizado');
        return this.ultimo;
      } catch (err) {
        logger.warn({ fuente: fuente.nombre, error: err.message }, '[TipoCambio] Fuente no disponible');
      }
    }
    return null;
  }

  _publico({ bs_por_usd, fuente, fecha }) {
    return { bs_por_usd, fuente, fecha };
  }
}

export const tipoCambioService = new TipoCambioService();
export default tipoCambioService;
