/**
 * Login: la app solo se usa con sesión iniciada (Google vía Supabase Auth).
 * Sirve para saber quién entra; no se guarda nada más del usuario.
 */
import { useState } from 'react';
import { ActivityIndicator, Animated, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Aparecer, Presionable, useOscilacion } from '../components/animaciones';
import Icono, { type NombreIcono } from '../components/Icono';
import Logo from '../components/Logo';
import PoweredByMeta from '../components/PoweredByMeta';
import { Aviso } from '../components/ui';
import { iniciarSesionConGoogle, LoginError } from '../services/supabase';
import { colors, espacio, margenBarraEstado, margenInferior, radio, sombra } from '../theme';

function LogoGoogle() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}

function Beneficio({ icono, texto }: { icono: NombreIcono; texto: string }) {
  return (
    <View style={styles.beneficio}>
      <View style={styles.beneficioIcono}>
        <Icono nombre={icono} tamano={18} />
      </View>
      <Text style={styles.beneficioTexto}>{texto}</Text>
    </View>
  );
}

export default function LoginScreen() {
  const flotar = useOscilacion(2200);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const entrar = async () => {
    setError(null);
    setCargando(true);
    try {
      // Si sale bien, App detecta la sesión nueva y cambia de pantalla sola.
      await iniciarSesionConGoogle();
    } catch (err) {
      setError(err instanceof LoginError ? err.message : 'No se pudo iniciar sesión. Inténtalo de nuevo.');
    } finally {
      setCargando(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.contenedor}>
      <Aparecer estilo={styles.cabecera} desplazamiento={24}>
        <Animated.View
          style={{ transform: [{ translateY: flotar.interpolate({ inputRange: [0, 1], outputRange: [0, -6] }) }] }}
        >
          <Logo />
        </Animated.View>
        <Text style={styles.lema}>Conoce el precio de mercado de un auto y qué revisar antes de comprarlo.</Text>
      </Aparecer>

      <Aparecer retraso={150} estilo={styles.beneficios}>
        <Beneficio icono="camera-outline" texto="Identifica el auto con una foto" />
        <Beneficio icono="pricetag-outline" texto="Precio estimado de mercado" />
        <Beneficio icono="construct-outline" texto="Fallas comunes y qué revisar" />
      </Aparecer>

      <Aparecer retraso={280}>
        <View style={styles.tarjeta}>
          <Text style={styles.titulo}>Inicia sesión</Text>
          <Text style={styles.detalle}>Usa tu cuenta de Google para entrar a ValorAuto.</Text>

          <Presionable
            accessibilityRole="button"
            onPress={entrar}
            disabled={cargando}
            estilo={[styles.botonGoogle, cargando && styles.inactivo]}
          >
            {cargando ? <ActivityIndicator color="#1F1F1F" /> : <LogoGoogle />}
            <Text style={styles.botonGoogleTexto}>{cargando ? 'Esperando a Google…' : 'Continuar con Google'}</Text>
          </Presionable>

          <View style={styles.privacidad}>
            <Icono nombre="lock-closed-outline" tamano={13} color={colors.textoSuave} />
            <Text style={styles.privacidadTexto}>Solo usamos tu nombre y email para identificarte.</Text>
          </View>

          {error ? (
            <Aparecer desplazamiento={6} estilo={styles.error}>
              <Aviso tipo="error">{error}</Aviso>
            </Aparecer>
          ) : null}
        </View>
      </Aparecer>

      <PoweredByMeta estilo={styles.pie} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flexGrow: 1,
    backgroundColor: colors.fondo,
    paddingTop: margenBarraEstado + espacio.xl,
    paddingHorizontal: espacio.l,
    paddingBottom: margenInferior + espacio.m,
  },
  cabecera: { alignItems: 'center', marginBottom: espacio.l },
  beneficios: { gap: 10, marginBottom: espacio.l, alignSelf: 'center' },
  beneficio: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  beneficioIcono: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.azulClaro,
    alignItems: 'center',
    justifyContent: 'center',
  },
  beneficioTexto: { fontSize: 15, color: colors.texto },
  privacidad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: espacio.m },
  privacidadTexto: { fontSize: 12, color: colors.textoSuave },
  lema: { marginTop: espacio.m, fontSize: 15, color: colors.textoSuave, textAlign: 'center', lineHeight: 22, maxWidth: 300 },
  tarjeta: {
    backgroundColor: colors.superficie,
    borderRadius: radio.l,
    borderWidth: 1,
    borderColor: colors.borde,
    padding: espacio.l,
    ...sombra,
  },
  titulo: { fontSize: 20, fontWeight: '700', color: colors.azul },
  detalle: { fontSize: 14, color: colors.textoSuave, marginTop: 4, marginBottom: espacio.l, lineHeight: 20 },
  botonGoogle: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    borderRadius: radio.m,
    borderWidth: 1,
    borderColor: '#DADCE0',
    backgroundColor: colors.blanco,
  },
  botonGoogleTexto: { fontSize: 16, fontWeight: '600', color: '#1F1F1F' },
  inactivo: { opacity: 0.6 },
  error: { marginTop: espacio.m },
  pie: { marginTop: 'auto', paddingTop: espacio.xl },
});
