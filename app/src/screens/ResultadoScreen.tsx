/**
 * Resultado: precio estimado y rango, más fallas comunes y puntos a revisar
 * primero para ese modelo (GET /revision, se cargan después del precio).
 * El precio sube contando, las secciones entran escalonadas y mientras carga la
 * revisión se muestran esqueletos.
 */
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Aparecer, Contador, Esqueleto } from '../components/animaciones';
import Icono, { type NombreIcono } from '../components/Icono';
import { GeneradoPorMeta } from '../components/PoweredByMeta';
import { Boton, BotonVolver, InsigniaIcono, Tarjeta } from '../components/ui';
import { getRevision, Revision, TasacionError, TasacionResult } from '../services/api';
import { colors, espacio, margenSuperior, radio } from '../theme';
import { bolivianos, capitalizar, decimal, dolares, fechaCorta, miles } from '../utils/formato';

type Props = {
  tasacion: TasacionResult;
  kilometraje: number;
  onVolver: () => void;
};

const SEVERIDAD: Record<'alta' | 'media' | 'baja', { texto: string; color: string; fondo: string; icono: NombreIcono }> = {
  alta: { texto: 'Alta', color: colors.rojo, fondo: colors.rojoClaro, icono: 'alert-circle' },
  media: { texto: 'Media', color: colors.ambar, fondo: colors.ambarClaro, icono: 'warning' },
  baja: { texto: 'Baja', color: colors.azulAccion, fondo: colors.azulClaro, icono: 'information-circle' },
};

function EncabezadoSeccion({ icono, titulo, deMeta }: { icono: NombreIcono; titulo: string; deMeta?: boolean }) {
  return (
    <View style={styles.encabezado}>
      <InsigniaIcono nombre={icono} tamano={36} />
      <Text style={[styles.tituloSeccion, styles.flex]}>{titulo}</Text>
      {deMeta && <GeneradoPorMeta texto="por" />}
    </View>
  );
}

function RevisionCargando() {
  return (
    <Tarjeta estilo={styles.seccion}>
      <View style={styles.cargandoFila}>
        <Icono nombre="search" tamano={18} color={colors.textoSuave} />
        <Text style={styles.cargandoTexto}>Buscando fallas comunes de este modelo…</Text>
      </View>
      {[0, 1, 2].map((i) => (
        <View key={i} style={styles.esqueletoItem}>
          <Esqueleto alto={14} ancho="60%" />
          <Esqueleto alto={12} ancho="90%" estilo={styles.esqueletoLinea} />
        </View>
      ))}
    </Tarjeta>
  );
}

export default function ResultadoScreen({ tasacion, kilometraje, onVolver }: Props) {
  const [revision, setRevision] = useState<Revision | null>(null);
  const [errorRevision, setErrorRevision] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    setRevision(null);
    setErrorRevision(null);
    getRevision({ marca: tasacion.marca, modelo: tasacion.modelo, anio: tasacion.anio })
      .then((r) => vigente && setRevision(r))
      .catch((err) => vigente && setErrorRevision(err instanceof TasacionError ? err.message : 'No se pudo cargar la revisión.'));
    return () => {
      vigente = false;
    };
  }, [tasacion, intento]);

  const vehiculo = `${capitalizar(tasacion.marca)} ${capitalizar(tasacion.modelo)} ${tasacion.anio}`;
  const precioDeMeta = tasacion.coincidencia === 'meta' || tasacion.fuente_precio === 'meta_estimacion';
  const precioDeReferencia = !precioDeMeta && tasacion.coincidencia && tasacion.coincidencia !== 'modelo';
  const bs = tasacion.bolivianos;
  const fechaCambio = bs ? fechaCorta(bs.tipo_cambio.fecha) : null;

  return (
    <ScrollView contentContainerStyle={styles.contenedor}>
      <BotonVolver onPress={onVolver} />

      <Aparecer>
        <Tarjeta estilo={styles.tarjetaPrecio}>
          <View style={styles.vehiculoFila}>
            <Icono nombre="car-sport" tamano={22} color={colors.azulClaro} />
            <Text style={styles.vehiculo}>{vehiculo}</Text>
          </View>
          <View style={styles.kmFila}>
            <Icono nombre="speedometer-outline" tamano={14} color={colors.azulClaro} />
            <Text style={styles.km}>{miles(kilometraje)} km</Text>
          </View>

          {precioDeMeta && <GeneradoPorMeta texto="Precio estimado por" estilo={styles.metaPrecio} />}

          <Text style={styles.etiquetaPrecio}>Precio estimado</Text>
          <Contador valor={Math.round(tasacion.precio_estimado)} formato={dolares} estilo={styles.precio} />

          <View style={styles.rangoFila}>
            <View style={styles.rangoBloque}>
              <Text style={styles.rangoEtiqueta}>Mínimo</Text>
              <Text style={styles.rangoValor}>{dolares(tasacion.precio_min)}</Text>
            </View>
            <View style={styles.rangoSeparador} />
            <View style={styles.rangoBloque}>
              <Text style={styles.rangoEtiqueta}>Máximo</Text>
              <Text style={styles.rangoValor}>{dolares(tasacion.precio_max)}</Text>
            </View>
          </View>

          {bs && (
            <View style={styles.bsBloque}>
              <Text style={styles.bsEtiqueta}>En bolivianos</Text>
              <Text style={styles.bsPrecio}>{bolivianos(bs.precio_estimado)}</Text>
              <Text style={styles.bsRango}>
                {bolivianos(bs.precio_min)} a {bolivianos(bs.precio_max)}
              </Text>
              <View style={styles.bsNotaFila}>
                <Icono nombre="swap-horizontal" tamano={13} color={colors.azulClaro} />
                <Text style={styles.bsNota}>
                  Dólar oficial Bs {decimal(bs.tipo_cambio.bs_por_usd)}
                  {fechaCambio ? ` del ${fechaCambio}` : ''} · {bs.tipo_cambio.fuente}
                </Text>
              </View>
            </View>
          )}

          {precioDeMeta && (
            <View style={styles.notaFila}>
              <Icono nombre="information-circle-outline" tamano={16} color={colors.fondo} />
              <Text style={styles.nota}>
                Este modelo no está en nuestra base de precios: es una estimación de Meta, tómala como referencia.
              </Text>
            </View>
          )}

          {precioDeReferencia && (
            <View style={styles.notaFila}>
              <Icono nombre="information-circle-outline" tamano={16} color={colors.fondo} />
              <Text style={styles.nota}>
                No encontramos este modelo exacto: es un precio de referencia para {capitalizar(tasacion.marca)}{' '}
                {tasacion.anio}.
              </Text>
            </View>
          )}
        </Tarjeta>
      </Aparecer>

      {!revision && !errorRevision && (
        <Aparecer retraso={150}>
          <RevisionCargando />
        </Aparecer>
      )}

      {errorRevision && (
        <Aparecer>
          <Tarjeta estilo={styles.seccion}>
            <View style={styles.cargandoFila}>
              <Icono nombre="cloud-offline-outline" tamano={20} color={colors.rojo} />
              <Text style={styles.errorTexto}>{errorRevision}</Text>
            </View>
            <Boton
              titulo="Reintentar"
              icono="refresh"
              variante="secundario"
              onPress={() => setIntento((i) => i + 1)}
              estilo={styles.reintentar}
            />
          </Tarjeta>
        </Aparecer>
      )}

      {revision && (
        <>
          {revision.fuente === 'generico' && (
            <Aparecer>
              <View style={styles.notaGenericaFila}>
                <Icono nombre="information-circle-outline" tamano={16} color={colors.textoSuave} />
                <Text style={styles.notaGenerica}>
                  No tenemos información específica de este modelo ahora; esta es una revisión general para autos usados.
                </Text>
              </View>
            </Aparecer>
          )}

          <Aparecer retraso={60}>
            <Tarjeta estilo={styles.seccion}>
              <EncabezadoSeccion icono="construct-outline" titulo="Fallas comunes" deMeta={revision.fuente === 'meta'} />
              {revision.fallas_comunes.length === 0 && <Text style={styles.detalle}>Sin fallas conocidas reportadas.</Text>}
              {revision.fallas_comunes.map((f, i) => {
                const s = SEVERIDAD[f.severidad] ?? SEVERIDAD.media;
                return (
                  <View key={`${f.titulo}-${i}`} style={[styles.item, i > 0 && styles.itemSeparado]}>
                    <Icono nombre={s.icono} tamano={20} color={s.color} />
                    <View style={styles.flex}>
                      <View style={styles.itemCabecera}>
                        <Text style={styles.itemTitulo}>{f.titulo}</Text>
                        <View style={[styles.chip, { backgroundColor: s.fondo }]}>
                          <Text style={[styles.chipTexto, { color: s.color }]}>{s.texto}</Text>
                        </View>
                      </View>
                      {!!f.detalle && <Text style={styles.detalle}>{f.detalle}</Text>}
                    </View>
                  </View>
                );
              })}
            </Tarjeta>
          </Aparecer>

          <Aparecer retraso={160}>
            <Tarjeta estilo={styles.seccion}>
              <EncabezadoSeccion icono="checkmark-done-outline" titulo="Revisar primero" deMeta={revision.fuente === 'meta'} />
              {revision.revisar_primero.map((r, i) => (
                <View key={`${r.titulo}-${i}`} style={[styles.item, i > 0 && styles.itemSeparado]}>
                  <View style={styles.numero}>
                    <Text style={styles.numeroTexto}>{i + 1}</Text>
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.itemTitulo}>{r.titulo}</Text>
                    {!!r.detalle && <Text style={styles.detalle}>{r.detalle}</Text>}
                  </View>
                </View>
              ))}
            </Tarjeta>
          </Aparecer>
        </>
      )}

      <Boton titulo="Tasar otro auto" icono="arrow-back" variante="secundario" onPress={onVolver} estilo={styles.botonVolver} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  contenedor: {
    flexGrow: 1,
    backgroundColor: colors.fondo,
    paddingTop: margenSuperior,
    paddingHorizontal: espacio.l,
    paddingBottom: espacio.xl,
  },
  tarjetaPrecio: { alignItems: 'center', paddingVertical: espacio.l, backgroundColor: colors.azul, borderColor: colors.azul },
  vehiculoFila: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  vehiculo: { fontSize: 20, fontWeight: '700', color: colors.blanco, textAlign: 'center', flexShrink: 1 },
  kmFila: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  km: { fontSize: 14, color: colors.azulClaro },
  etiquetaPrecio: { fontSize: 12, color: colors.azulClaro, marginTop: espacio.l, textTransform: 'uppercase', letterSpacing: 1.2 },
  precio: { fontSize: 44, fontWeight: '800', color: colors.blanco, marginTop: espacio.xs, letterSpacing: -0.5 },
  rangoFila: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: espacio.m,
    paddingVertical: espacio.s,
    paddingHorizontal: espacio.m,
    borderRadius: radio.m,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  rangoBloque: { alignItems: 'center', paddingHorizontal: espacio.m },
  rangoEtiqueta: { fontSize: 11, color: colors.azulClaro, textTransform: 'uppercase', letterSpacing: 0.8 },
  rangoValor: { fontSize: 16, fontWeight: '700', color: colors.blanco, marginTop: 2 },
  rangoSeparador: { width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.2)' },
  metaPrecio: { alignSelf: 'center', marginTop: espacio.m },
  bsBloque: {
    alignSelf: 'stretch',
    alignItems: 'center',
    marginTop: espacio.m,
    paddingTop: espacio.m,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.25)',
  },
  bsEtiqueta: { fontSize: 11, color: colors.azulClaro, textTransform: 'uppercase', letterSpacing: 1.2 },
  bsPrecio: { fontSize: 28, fontWeight: '800', color: colors.blanco, marginTop: 2 },
  bsRango: { fontSize: 14, fontWeight: '600', color: colors.azulClaro, marginTop: 2 },
  bsNotaFila: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: espacio.s, paddingHorizontal: espacio.s },
  bsNota: { fontSize: 11, color: colors.azulClaro, textAlign: 'center', flexShrink: 1 },
  notaFila: { flexDirection: 'row', gap: 6, marginTop: espacio.m, paddingHorizontal: espacio.s },
  nota: { flex: 1, fontSize: 13, color: colors.fondo, lineHeight: 19 },
  cargandoFila: { flexDirection: 'row', alignItems: 'center', gap: espacio.s },
  cargandoTexto: { color: colors.textoSuave, flexShrink: 1 },
  esqueletoItem: { marginTop: espacio.m },
  esqueletoLinea: { marginTop: 8 },
  notaGenericaFila: { flexDirection: 'row', gap: 6, marginTop: espacio.l },
  notaGenerica: { flex: 1, fontSize: 13, color: colors.textoSuave, lineHeight: 19 },
  seccion: { marginTop: espacio.m },
  encabezado: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: espacio.s },
  tituloSeccion: { fontSize: 18, fontWeight: '700', color: colors.azul },
  item: { flexDirection: 'row', gap: 10, paddingVertical: espacio.xs },
  itemSeparado: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borde, paddingTop: espacio.s, marginTop: espacio.s },
  itemCabecera: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: espacio.s },
  itemTitulo: { fontSize: 15, fontWeight: '600', color: colors.texto, flexShrink: 1 },
  detalle: { fontSize: 14, color: colors.textoSuave, marginTop: 2, lineHeight: 20 },
  chip: { borderRadius: radio.s, paddingHorizontal: 8, paddingVertical: 3 },
  chipTexto: { fontSize: 12, fontWeight: '700' },
  numero: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.azulClaro,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  numeroTexto: { color: colors.azul, fontWeight: '700', fontSize: 12 },
  errorTexto: { color: colors.rojo, fontSize: 14, flex: 1 },
  reintentar: { marginTop: espacio.m },
  botonVolver: { marginTop: espacio.l },
});
