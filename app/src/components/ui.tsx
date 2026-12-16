/**
 * Piezas visuales compartidas por las pantallas: botones, campo de texto,
 * tarjeta, aviso y botón de volver. Íconos de Ionicons (Icono) y animación de
 * toque (Presionable).
 */
import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { Presionable } from './animaciones';
import Icono, { type NombreIcono } from './Icono';
import { colors, espacio, radio, sombra } from '../theme';

type BotonProps = {
  titulo: string;
  onPress: () => void;
  cargando?: boolean;
  deshabilitado?: boolean;
  variante?: 'primario' | 'secundario';
  icono?: NombreIcono;
  estilo?: StyleProp<ViewStyle>;
};

export function Boton({ titulo, onPress, cargando, deshabilitado, variante = 'primario', icono, estilo }: BotonProps) {
  const primario = variante === 'primario';
  const inactivo = deshabilitado || cargando;
  const colorContenido = primario ? colors.blanco : colors.azulAccion;
  return (
    <Presionable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactivo, busy: !!cargando }}
      onPress={onPress}
      disabled={inactivo}
      estilo={[styles.boton, primario ? styles.botonPrimario : styles.botonSecundario, inactivo && styles.inactivo, estilo]}
    >
      {cargando ? (
        <ActivityIndicator color={colorContenido} />
      ) : (
        <View style={styles.botonContenido}>
          {icono ? <Icono nombre={icono} tamano={19} color={colorContenido} /> : null}
          <Text style={primario ? styles.botonPrimarioTexto : styles.botonSecundarioTexto}>{titulo}</Text>
        </View>
      )}
    </Presionable>
  );
}

/** "Volver" con flecha, arriba a la izquierda de las pantallas internas. */
export function BotonVolver({ onPress }: { onPress: () => void }) {
  return (
    <Presionable onPress={onPress} hitSlop={12} accessibilityRole="button" accessibilityLabel="Volver" estilo={styles.volver}>
      <Icono nombre="chevron-back" tamano={20} />
      <Text style={styles.volverTexto}>Volver</Text>
    </Presionable>
  );
}

export function Etiqueta({ children }: { children: ReactNode }) {
  return <Text style={styles.etiqueta}>{children}</Text>;
}

export function Campo({
  etiqueta,
  error,
  icono,
  ...props
}: TextInputProps & { etiqueta: string; error?: string | null; icono?: NombreIcono }) {
  const [enfocado, setEnfocado] = useState(false);
  return (
    <View style={styles.campo}>
      <Etiqueta>{etiqueta}</Etiqueta>
      <View style={[styles.inputFila, enfocado && styles.inputEnfocado, error ? styles.inputError : null]}>
        {icono ? <Icono nombre={icono} tamano={18} color={enfocado ? colors.azulAccion : colors.textoSuave} /> : null}
        <TextInput
          placeholderTextColor={colors.textoSuave}
          style={styles.inputTexto}
          {...props}
          onFocus={(e) => {
            setEnfocado(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setEnfocado(false);
            props.onBlur?.(e);
          }}
        />
      </View>
      {error ? (
        <View style={styles.errorFila}>
          <Icono nombre="alert-circle" tamano={14} color={colors.rojo} />
          <Text style={styles.errorCampo}>{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function Tarjeta({ children, estilo }: { children: ReactNode; estilo?: StyleProp<ViewStyle> }) {
  return <View style={[styles.tarjeta, estilo]}>{children}</View>;
}

export function Aviso({ tipo, children }: { tipo: 'error' | 'info'; children: ReactNode }) {
  const esError = tipo === 'error';
  const color = esError ? colors.rojo : colors.azul;
  return (
    <View style={[styles.aviso, esError ? styles.avisoError : styles.avisoInfo]}>
      <Icono nombre={esError ? 'alert-circle' : 'information-circle'} tamano={20} color={color} />
      <Text style={[styles.avisoTexto, { color }]}>{children}</Text>
    </View>
  );
}

/** Ícono dentro de un círculo de color suave (encabezados de sección, opciones). */
export function InsigniaIcono({
  nombre,
  color = colors.azulAccion,
  fondo = colors.azulClaro,
  tamano = 44,
}: {
  nombre: NombreIcono;
  color?: string;
  fondo?: string;
  tamano?: number;
}) {
  return (
    <View style={[styles.insignia, { width: tamano, height: tamano, borderRadius: tamano / 2, backgroundColor: fondo }]}>
      <Icono nombre={nombre} tamano={tamano * 0.5} color={color} />
    </View>
  );
}

export const estilosCampo = StyleSheet.create({
  input: {
    backgroundColor: colors.superficie,
    borderWidth: 1,
    borderColor: colors.borde,
    borderRadius: radio.m,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 16,
    color: colors.texto,
  },
});

const styles = StyleSheet.create({
  boton: {
    minHeight: 54,
    borderRadius: radio.m,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espacio.m,
  },
  botonContenido: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  botonPrimario: { backgroundColor: colors.azulAccion, ...sombra, shadowOpacity: 0.18 },
  botonSecundario: { borderWidth: 1.5, borderColor: colors.azulAccion, backgroundColor: colors.superficie },
  botonPrimarioTexto: { color: colors.blanco, fontWeight: '700', fontSize: 16 },
  botonSecundarioTexto: { color: colors.azulAccion, fontWeight: '700', fontSize: 15 },
  inactivo: { opacity: 0.55 },
  volver: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 2, marginBottom: espacio.m, marginLeft: -4 },
  volverTexto: { fontSize: 16, color: colors.azulAccion, fontWeight: '600' },
  campo: { marginBottom: espacio.m },
  etiqueta: { fontSize: 13, fontWeight: '600', color: colors.azul, marginBottom: 6 },
  inputFila: {
    ...estilosCampo.input,
    paddingVertical: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inputTexto: { flex: 1, paddingVertical: 13, fontSize: 16, color: colors.texto },
  inputEnfocado: { borderColor: colors.azulAccion, backgroundColor: colors.blanco },
  inputError: { borderColor: colors.rojo },
  errorFila: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 5 },
  errorCampo: { color: colors.rojo, fontSize: 12, flexShrink: 1 },
  tarjeta: {
    backgroundColor: colors.superficie,
    borderRadius: radio.l,
    borderWidth: 1,
    borderColor: colors.borde,
    padding: espacio.m,
    ...sombra,
  },
  aviso: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: radio.m, padding: 12, marginBottom: espacio.m },
  avisoError: { backgroundColor: colors.rojoClaro },
  avisoInfo: { backgroundColor: colors.azulClaro },
  avisoTexto: { flex: 1, fontSize: 14, lineHeight: 20 },
  insignia: { alignItems: 'center', justifyContent: 'center' },
});
