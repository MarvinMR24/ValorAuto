/**
 * Mantiene la precalc.db publicada en Blob al día sin reiniciar la Function.
 *
 * - La primera llamada descarga la base y crea el servicio.
 * - Después revisa el ETag como máximo cada `intervaloMs`; si cambió, la descarga
 *   (`descargarSiCambio` baja a un archivo temporal y renombra: nunca deja una base a
 *   medio escribir), crea un servicio nuevo y cierra el anterior.
 * - Las llamadas simultáneas comparten la misma descarga.
 * - Si una actualización falla, sigue sirviendo la base anterior.
 *
 * @param {object} deps
 * @param {(etagActual: string|null) => Promise<{etag: string, meta: {version?: string, filas?: number}}|null>} deps.descargarSiCambio
 *        null si el ETag no cambió.
 * @param {() => object} deps.crearServicio  SqlitePrecalcService nuevo sobre la base descargada.
 */
export function crearBaseRemota({ descargarSiCambio, crearServicio, ahora = Date.now, intervaloMs = 60_000, log = console }) {
  let actual = null; // { servicio, etag, meta }
  let ultimaRevision = -Infinity;
  let enCurso = null;

  async function revisar() {
    try {
      const nueva = await descargarSiCambio(actual?.etag ?? null);
      if (!nueva) return;
      const anterior = actual;
      actual = { servicio: crearServicio(), etag: nueva.etag, meta: nueva.meta ?? {} };
      try {
        anterior?.servicio?.db?.close?.();
      } catch {
        /* la conexión vieja ya no se usa */
      }
      log.info?.(`[precios] base cargada: etag=${nueva.etag} version=${actual.meta.version ?? '?'}`);
    } catch (err) {
      log.error?.(`[precios] no se pudo actualizar la base: ${err.message}`);
    } finally {
      // También tras un error: con Blob caído no se reintenta en cada pedido
      ultimaRevision = ahora();
    }
  }

  return {
    async servicio() {
      if (!actual || ahora() - ultimaRevision >= intervaloMs) {
        enCurso ??= revisar().finally(() => {
          enCurso = null;
        });
        await enCurso;
      }
      return actual?.servicio ?? null;
    },
    info() {
      if (!actual) return null;
      return { etag: actual.etag, version: actual.meta.version ?? null, filas: actual.meta.filas ?? null };
    },
  };
}
