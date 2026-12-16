/**
 * Animaciones compartidas, con el Animated de React Native (sin dependencias nativas
 * nuevas: funciona en Expo Go). Todas usan el driver nativo salvo el contador de precio.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, type PressableProps, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { colors, radio } from '../theme';

/** Entrada: aparece y sube unos píxeles. `retraso` (ms) permite escalonar varios bloques. */
export function Aparecer({
  children,
  retraso = 0,
  desplazamiento = 14,
  estilo,
}: {
  children: ReactNode;
  retraso?: number;
  desplazamiento?: number;
  estilo?: StyleProp<ViewStyle>;
}) {
  const avance = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(avance, {
      toValue: 1,
      duration: 420,
      delay: retraso,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [avance, retraso]);

  return (
    <Animated.View
      style={[
        estilo,
        {
          opacity: avance,
          transform: [{ translateY: avance.interpolate({ inputRange: [0, 1], outputRange: [desplazamiento, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Pressable que se encoge levemente al tocarlo (resorte al soltar). */
export function Presionable({
  children,
  estilo,
  escala = 0.97,
  disabled,
  ...props
}: Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  estilo?: StyleProp<ViewStyle>;
  escala?: number;
}) {
  const valor = useRef(new Animated.Value(1)).current;
  const animar = (hacia: number) =>
    Animated.spring(valor, { toValue: hacia, useNativeDriver: true, speed: 40, bounciness: hacia === 1 ? 6 : 0 }).start();

  return (
    <Pressable
      {...props}
      disabled={disabled}
      onPressIn={(e) => {
        animar(escala);
        props.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        animar(1);
        props.onPressOut?.(e);
      }}
    >
      <Animated.View style={[estilo, { transform: [{ scale: valor }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Número que sube contando desde 0 hasta `valor` (ej. el precio estimado). */
export function Contador({
  valor,
  formato,
  duracion = 900,
  estilo,
}: {
  valor: number;
  formato: (n: number) => string;
  duracion?: number;
  estilo?: StyleProp<TextStyle>;
}) {
  const avance = useRef(new Animated.Value(0)).current;
  const [mostrado, setMostrado] = useState(0);

  useEffect(() => {
    avance.setValue(0);
    const id = avance.addListener(({ value }) => setMostrado(Math.round(value)));
    Animated.timing(avance, {
      toValue: valor,
      duration: duracion,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start(() => setMostrado(valor));
    return () => avance.removeListener(id);
  }, [avance, valor, duracion]);

  return <Text style={estilo}>{formato(mostrado)}</Text>;
}

/** Bloque gris con brillo pulsante mientras algo carga (esqueleto). */
export function Esqueleto({ alto = 14, ancho = '100%', estilo }: { alto?: number; ancho?: number | `${number}%`; estilo?: StyleProp<ViewStyle> }) {
  const pulso = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const ciclo = Animated.loop(
      Animated.sequence([
        Animated.timing(pulso, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulso, { toValue: 0.45, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    ciclo.start();
    return () => ciclo.stop();
  }, [pulso]);

  return <Animated.View style={[styles.esqueleto, { height: alto, width: ancho, opacity: pulso }, estilo]} />;
}

/** Valor que oscila 0 → 1 → 0 sin parar (línea de escaneo, halos). */
export function useOscilacion(duracion = 1400) {
  const valor = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const ciclo = Animated.loop(
      Animated.sequence([
        Animated.timing(valor, { toValue: 1, duration: duracion, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(valor, { toValue: 0, duration: duracion, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ])
    );
    ciclo.start();
    return () => ciclo.stop();
  }, [valor, duracion]);
  return valor;
}

const styles = StyleSheet.create({
  esqueleto: { backgroundColor: colors.borde, borderRadius: radio.s },
});
