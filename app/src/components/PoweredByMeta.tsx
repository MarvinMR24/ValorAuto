/**
 * Atribución a Meta: la identificación por foto, la revisión de fallas y el precio de
 * respaldo usan la Meta Model API (Muse Spark), ADR-0013.
 *
 * - PoweredByMeta: sello del pie de la app ("Powered by" + logo).
 * - GeneradoPorMeta: etiqueta chica junto a cada resultado que generó Meta.
 */
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import MetaLogo from './MetaLogo';

export default function PoweredByMeta({ estilo }: { estilo?: object }) {
  return (
    <View style={[styles.fila, estilo]} accessibilityLabel="Powered by Meta">
      <Text style={styles.texto}>Powered by</Text>
      <MetaLogo alto={14} />
    </View>
  );
}

export function GeneradoPorMeta({ texto = 'Generado por', estilo }: { texto?: string; estilo?: object }) {
  return (
    <View style={[styles.etiqueta, estilo]} accessibilityLabel={`${texto} Meta`}>
      <Text style={styles.textoEtiqueta}>{texto}</Text>
      <MetaLogo alto={10} />
    </View>
  );
}

const styles = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  texto: { fontSize: 12, color: colors.textoSuave },
  etiqueta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#EEF4FF',
  },
  textoEtiqueta: { fontSize: 11, fontWeight: '600', color: colors.textoSuave },
});
