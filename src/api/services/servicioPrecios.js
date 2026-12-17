import { config } from '../config/config.js';
import { PreciosRemotosService } from './preciosRemotos.service.js';
import { sqliteService } from './sqlite.service.js';

/**
 * De dónde sale el precio y el catálogo:
 * - con PRECIOS_API_URL: la API de precios en Azure (ADR-0014);
 * - sin ella: la precalc.db local (desarrollo, tests y docker compose).
 */
export const servicioPrecios = config.preciosApi.url
  ? new PreciosRemotosService({
      url: config.preciosApi.url,
      clave: config.preciosApi.clave,
      timeoutMs: config.preciosApi.timeoutMs,
    })
  : sqliteService;

export default servicioPrecios;
