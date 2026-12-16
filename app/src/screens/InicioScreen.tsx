/**
 * Inicio: saludo y las dos formas de tasar (ingresar datos o usar una foto).
 * Las tarjetas entran escalonadas y se encogen al tocarlas.
 */
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Aparecer, Presionable } from '../components/animaciones';
import Icono, { type NombreIcono } from '../components/Icono';
import { LogoMarca } from '../components/Logo';
import { InsigniaIcono } from '../components/ui';
import { colors, espacio, margenSuperior, radio, sombra } from '../theme';

type Props = {
  nombre: string;
  onElegir: (modo: 'datos' | 'foto') => void;
};

function Opcion({
  titulo,
  detalle,
  icono,
  destacada,
  onPress,
}: {
  titulo: string;
  detalle: string;
  icono: NombreIcono;
  destacada?: boolean;
  onPress: () => void;
}) {
  return (
    <Presionable accessibilityRole="button" onPress={onPress} estilo={[styles.opcion, destacada && styles.opcionDestacada]}>
      <InsigniaIcono
        nombre={icono}
        tamano={52}
        color={destacada ? colors.blanco : colors.azulAccion}
        fondo={destacada ? 'rgba(255,255,255,0.16)' : colors.azulClaro}
      />
      <View style={styles.opcionTextos}>
        <Text style={[styles.opcionTitulo, destacada && styles.textoClaro]}>{titulo}</Text>
        <Text style={[styles.opcionDetalle, destacada && styles.detalleClaro]}>{detalle}</Text>
      </View>
      <Icono nombre="chevron-forward" tamano={22} color={destacada ? colors.blanco : colors.azulAccion} />
    </Presionable>
  );
}

function Paso({ icono, texto }: { icono: NombreIcono; texto: string }) {
  return (
    <View style={styles.paso}>
      <Icono nombre={icono} tamano={18} color={colors.azulAccion} />
      <Text style={styles.pasoTexto}>{texto}</Text>
    </View>
  );
}

export default function InicioScreen({ nombre, onElegir }: Props) {
  const primerNombre = nombre.split(/\s+/)[0] ?? nombre;

  return (
    <ScrollView contentContainerStyle={styles.contenedor}>
      <Aparecer estilo={styles.cabecera}>
        <LogoMarca ancho={72} />
        <Text style={styles.saludo}>Hola, {primerNombre}</Text>
        <Text style={styles.lema}>Conoce el precio de mercado de un auto y qué revisar antes de comprarlo.</Text>
      </Aparecer>

      <View style={styles.opciones}>
        <Aparecer retraso={120}>
          <Opcion
            titulo="Usar una foto"
            detalle="Identificamos marca, modelo y año desde la imagen."
            icono="camera"
            destacada
            onPress={() => onElegir('foto')}
          />
        </Aparecer>
        <Aparecer retraso={220}>
          <Opcion
            titulo="Ingresar datos"
            detalle="Marca, modelo, año y kilometraje."
            icono="create-outline"
            onPress={() => onElegir('datos')}
          />
        </Aparecer>
      </View>

      <Aparecer retraso={340} estilo={styles.comoFunciona}>
        <Text style={styles.comoTitulo}>Qué obtienes</Text>
        <Paso icono="pricetag-outline" texto="Precio estimado y su rango" />
        <Paso icono="construct-outline" texto="Fallas comunes de ese modelo" />
        <Paso icono="checkmark-done-outline" texto="Qué revisar primero al comprarlo" />
      </Aparecer>

      <View style={styles.pie}>
        <Icono nombre="information-circle-outline" tamano={14} color={colors.textoSuave} />
        <Text style={styles.pieTexto}>Precios referenciales en US$, de un modelo entrenado con el mercado de EE. UU.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flexGrow: 1,
    backgroundColor: colors.fondo,
    paddingTop: margenSuperior + espacio.m,
    paddingHorizontal: espacio.l,
    paddingBottom: espacio.l,
  },
  cabecera: { alignItems: 'center', marginBottom: espacio.l },
  saludo: { marginTop: espacio.m, fontSize: 26, fontWeight: '800', color: colors.azul, letterSpacing: -0.3 },
  lema: { marginTop: espacio.xs, fontSize: 15, color: colors.textoSuave, textAlign: 'center', lineHeight: 22, maxWidth: 300 },
  opciones: { gap: espacio.m },
  opcion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espacio.m,
    backgroundColor: colors.superficie,
    borderRadius: radio.l,
    borderWidth: 1,
    borderColor: colors.borde,
    padding: espacio.m,
    minHeight: 96,
    ...sombra,
  },
  opcionDestacada: { backgroundColor: colors.azul, borderColor: colors.azul, shadowOpacity: 0.2 },
  opcionTextos: { flex: 1 },
  opcionTitulo: { fontSize: 18, fontWeight: '700', color: colors.azul },
  opcionDetalle: { fontSize: 14, color: colors.textoSuave, marginTop: 2, lineHeight: 20 },
  textoClaro: { color: colors.blanco },
  detalleClaro: { color: colors.azulClaro },
  comoFunciona: {
    marginTop: espacio.l,
    padding: espacio.m,
    borderRadius: radio.l,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borde,
    gap: 10,
  },
  comoTitulo: { fontSize: 13, fontWeight: '700', color: colors.textoSuave, textTransform: 'uppercase', letterSpacing: 0.8 },
  paso: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pasoTexto: { fontSize: 15, color: colors.texto },
  pie: { marginTop: 'auto', paddingTop: espacio.l, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  pieTexto: { fontSize: 12, color: colors.textoSuave, textAlign: 'center', flexShrink: 1 },
});
