import { expect, test } from 'bun:test';
import { crearBaseRemota } from '../src/baseRemota.js';

/** Blob simulado: cada versión publicada tiene un ETag nuevo. */
function escenario() {
  const estado = { etag: '"v1"', descargas: 0, falla: false, cerrados: [], creados: 0, t: 0 };
  const descargarSiCambio = async (etagActual) => {
    if (estado.falla) throw new Error('blob caído');
    if (etagActual === estado.etag) return null;
    estado.descargas += 1;
    await new Promise((r) => setTimeout(r, 5));
    return { etag: estado.etag, meta: { version: `ver-${estado.etag}`, filas: 10 } };
  };
  const crearServicio = () => {
    estado.creados += 1;
    const id = estado.creados;
    return { id, db: { close: () => estado.cerrados.push(id) } };
  };
  const base = crearBaseRemota({ descargarSiCambio, crearServicio, ahora: () => estado.t, intervaloMs: 60_000 });
  return { estado, base };
}

test('la primera llamada descarga y crea el servicio', async () => {
  const { estado, base } = escenario();
  const s = await base.servicio();
  expect(s.id).toBe(1);
  expect(estado.descargas).toBe(1);
  expect(base.info()).toEqual({ etag: '"v1"', version: 'ver-"v1"', filas: 10 });
});

test('recarga cuando cambia el ETag y no antes de 60 s', async () => {
  const { estado, base } = escenario();
  await base.servicio();
  estado.etag = '"v2"';
  estado.t = 30_000;
  expect((await base.servicio()).id).toBe(1); // todavía no revisa
  estado.t = 61_000;
  const nuevo = await base.servicio();
  expect(nuevo.id).toBe(2);
  expect(estado.cerrados).toEqual([1]); // el servicio anterior se cierra
  expect(base.info().etag).toBe('"v2"');
});

test('sin cambios en el ETag no vuelve a descargar', async () => {
  const { estado, base } = escenario();
  await base.servicio();
  estado.t = 120_000;
  expect((await base.servicio()).id).toBe(1);
  expect(estado.descargas).toBe(1);
});

test('dos llamadas simultáneas hacen una sola descarga', async () => {
  const { estado, base } = escenario();
  const [a, b] = await Promise.all([base.servicio(), base.servicio()]);
  expect(a).toBe(b);
  expect(estado.descargas).toBe(1);
});

test('si la descarga nueva falla, sigue sirviendo la base anterior', async () => {
  const { estado, base } = escenario();
  await base.servicio();
  estado.falla = true;
  estado.t = 61_000;
  expect((await base.servicio()).id).toBe(1);
  expect(base.info().etag).toBe('"v1"');
});

test('sin base y con Blob caído devuelve null', async () => {
  const { estado, base } = escenario();
  estado.falla = true;
  expect(await base.servicio()).toBeNull();
  expect(base.info()).toBeNull();
});
