/**
 * Navegación de ValorAuto: sin sesión se muestra el login (Google vía Supabase);
 * con sesión, la barra superior con el perfil y una pila simple inicio → formulario → resultado.
 * Las pantallas anteriores quedan montadas (ocultas) para que al volver de
 * resultados el formulario conserve lo que se escribió. El botón atrás de
 * Android hace pop de la pila.
 *
 * EXPO_PUBLIC_SALTAR_LOGIN=true (solo el build web de las pruebas E2E, tests/e2e) entra
 * directo con un usuario de prueba. No abre nada: el backend sigue exigiendo token salvo
 * que se levante con AUTH_REQUIRED=false. Nunca activarlo en el build que se distribuye.
 */
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import BarraSuperior from './src/components/BarraSuperior';
import PoweredByMeta from './src/components/PoweredByMeta';
import LoginScreen from './src/screens/LoginScreen';
import InicioScreen from './src/screens/InicioScreen';
import FormularioScreen from './src/screens/FormularioScreen';
import ResultadoScreen from './src/screens/ResultadoScreen';
import { despertarServidor, type TasacionResult } from './src/services/api';
import { cerrarSesion, usuarioDe, useSesion, type Usuario } from './src/services/supabase';
import { colors, espacio, margenInferior } from './src/theme';

const SALTAR_LOGIN = process.env.EXPO_PUBLIC_SALTAR_LOGIN === 'true';
const USUARIO_DE_PRUEBA: Usuario = { nombre: 'Prueba E2E', email: null, foto: null };

type Ruta =
  | { nombre: 'inicio' }
  | { nombre: 'formulario'; modo: 'datos' | 'foto' }
  | { nombre: 'resultado'; tasacion: TasacionResult; kilometraje: number };

export default function App() {
  const { sesion, cargando } = useSesion();
  const [pila, setPila] = useState<Ruta[]>([{ nombre: 'inicio' }]);

  // El backend en Azure escala a cero: se lo despierta mientras el usuario inicia sesión.
  useEffect(() => {
    despertarServidor();
  }, []);

  // Al cerrar sesión (o si vence), la próxima vez se entra desde el inicio.
  useEffect(() => {
    if (!sesion && !SALTAR_LOGIN) setPila([{ nombre: 'inicio' }]);
  }, [sesion]);

  const ir = useCallback((ruta: Ruta) => setPila((p) => [...p, ruta]), []);
  const volver = useCallback(() => setPila((p) => (p.length > 1 ? p.slice(0, -1) : p)), []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (pila.length > 1) {
        volver();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [pila.length, volver]);

  if (cargando && !SALTAR_LOGIN) {
    return (
      <View style={[styles.app, styles.centrado]}>
        <ActivityIndicator color={colors.azulAccion} />
        <StatusBar style="dark" />
      </View>
    );
  }

  if (!sesion && !SALTAR_LOGIN) {
    return (
      <View style={styles.app}>
        <LoginScreen />
        <StatusBar style="dark" />
      </View>
    );
  }

  const usuario = sesion ? usuarioDe(sesion) : USUARIO_DE_PRUEBA;

  return (
    <View style={styles.app}>
      <BarraSuperior usuario={usuario} onCerrarSesion={() => cerrarSesion()} />
      <View style={styles.app}>
        {pila.map((ruta, i) => {
          const visible = i === pila.length - 1;
          return (
            <View key={`${ruta.nombre}-${i}`} style={[styles.app, !visible && styles.oculta]}>
              {ruta.nombre === 'inicio' && (
                <InicioScreen nombre={usuario.nombre} onElegir={(modo) => ir({ nombre: 'formulario', modo })} />
              )}
              {ruta.nombre === 'formulario' && (
                <FormularioScreen
                  modo={ruta.modo}
                  onVolver={volver}
                  onResultado={(tasacion, kilometraje) => ir({ nombre: 'resultado', tasacion, kilometraje })}
                />
              )}
              {ruta.nombre === 'resultado' && (
                <ResultadoScreen tasacion={ruta.tasacion} kilometraje={ruta.kilometraje} onVolver={volver} />
              )}
            </View>
          );
        })}
      </View>
      <PoweredByMeta estilo={styles.pie} />
      <StatusBar style="dark" />
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.fondo },
  oculta: { display: 'none' },
  centrado: { alignItems: 'center', justifyContent: 'center' },
  pie: {
    paddingTop: espacio.s,
    paddingBottom: margenInferior,
    backgroundColor: colors.fondo,
    borderTopWidth: 1,
    borderTopColor: colors.borde,
  },
});
