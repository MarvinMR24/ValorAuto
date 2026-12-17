/**
 * API de precios de ValorAuto (Azure Functions, Flex Consumption, Node 22). ADR-0014.
 *
 *   GET /api/precio?marca&modelo&anio&km[&tipo]   precio precalculado (misma búsqueda que el backend)
 *   GET /api/catalogo                             marcas, modelos y rango de años
 *   GET /api/salud                                versión de la base que se está sirviendo
 *
 * Las rutas piden la clave de la Function (`?code=` o cabecera `x-functions-key`).
 * La base es la precalc.db que publica el job de reentrenamiento en Blob
 * (contenedor `precalc`); se lee con la identidad administrada, sin claves.
 *
 * `compartido/` lo arma scripts/azure/desplegar_funcion.sh copiando el código del backend
 * (sqlite.service.js, normalizer, logger, config): una sola implementación de la búsqueda.
 */
import { app } from '@azure/functions';
import { DefaultAzureCredential } from '@azure/identity';
import { BlobServiceClient } from '@azure/storage-blob';
import { rename } from 'node:fs/promises';
import { SqlitePrecalcService } from '../compartido/services/sqlite.service.js';
import { crearBaseRemota } from './baseRemota.js';
import { manejarCatalogo, manejarPrecio, manejarSalud } from './manejadores.js';

const RUTA_DB = process.env.DB_PATH || '/tmp/precalc.db';
const contenedor = new BlobServiceClient(
  `https://${process.env.AZURE_STORAGE_ACCOUNT}.blob.core.windows.net`,
  new DefaultAzureCredential()
).getContainerClient('precalc');

async function descargarSiCambio(etagActual) {
  const blobDb = contenedor.getBlobClient('precalc.db');
  const { etag } = await blobDb.getProperties();
  if (etag === etagActual) return null;

  // Se baja a un temporal y se renombra: nunca se abre una base a medio descargar.
  // ifMatch: si el job publica justo ahora, falla y se reintenta en la próxima revisión.
  const temporal = `${RUTA_DB}.tmp`;
  await blobDb.downloadToFile(temporal, 0, undefined, { conditions: { ifMatch: etag } });
  await rename(temporal, RUTA_DB);

  let meta = {};
  try {
    meta = JSON.parse((await contenedor.getBlobClient('precalc.json').downloadToBuffer()).toString());
  } catch {
    /* precalc.json es informativo */
  }
  return { etag, meta };
}

const base = crearBaseRemota({ descargarSiCambio, crearServicio: () => new SqlitePrecalcService() });
const obtenerServicio = () => base.servicio();

const ruta = (nombre, manejar) =>
  app.http(nombre, { methods: ['GET'], authLevel: 'function', route: nombre, handler: manejar });

ruta('precio', (req) => manejarPrecio(req.query, obtenerServicio));
ruta('catalogo', () => manejarCatalogo(obtenerServicio));
ruta('salud', () => manejarSalud(obtenerServicio, () => base.info()));
