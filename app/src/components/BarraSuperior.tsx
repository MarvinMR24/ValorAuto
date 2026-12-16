/**
 * Barra superior de la app con sesión iniciada: logo a la izquierda y, a la derecha,
 * el perfil (nombre del usuario de Google). Al tocarlo se abre un menú con el email
 * y "Cerrar sesión".
 */
import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Aparecer, Presionable } from './animaciones';
import Icono from './Icono';
import Logo from './Logo';
import type { Usuario } from '../services/supabase';
import { colors, espacio, margenBarraEstado, radio, sombra } from '../theme';

type Props = {
  usuario: Usuario;
  onCerrarSesion: () => void;
};

const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

function Avatar({ usuario, tamano }: { usuario: Usuario; tamano: number }) {
  const forma = { width: tamano, height: tamano, borderRadius: tamano / 2 };
  if (usuario.foto) {
    return <Image source={{ uri: usuario.foto }} style={[styles.avatar, forma]} accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={[styles.avatar, styles.avatarIniciales, forma]}>
      <Text style={[styles.inicialesTexto, { fontSize: tamano * 0.4 }]}>{iniciales(usuario.nombre)}</Text>
    </View>
  );
}

export default function BarraSuperior({ usuario, onCerrarSesion }: Props) {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const primerNombre = usuario.nombre.split(/\s+/)[0] ?? usuario.nombre;

  return (
    <View style={styles.barra}>
      <Logo tamano="chico" />

      <Presionable
        accessibilityRole="button"
        accessibilityLabel={`Perfil de ${usuario.nombre}`}
        onPress={() => setMenuAbierto(true)}
        hitSlop={8}
        estilo={styles.perfil}
      >
        <Avatar usuario={usuario} tamano={30} />
        <Text style={styles.nombre} numberOfLines={1}>
          {primerNombre}
        </Text>
        <Icono nombre={menuAbierto ? 'chevron-up' : 'chevron-down'} tamano={16} />
      </Presionable>

      <Modal transparent visible={menuAbierto} animationType="fade" onRequestClose={() => setMenuAbierto(false)}>
        <Pressable style={styles.fondoMenu} onPress={() => setMenuAbierto(false)} accessibilityLabel="Cerrar menú">
          <Aparecer desplazamiento={-8} estilo={styles.menu}>
            <View style={styles.menuCabecera}>
              <Avatar usuario={usuario} tamano={40} />
              <View style={styles.menuTextos}>
                <Text style={styles.menuNombre} numberOfLines={1}>
                  {usuario.nombre}
                </Text>
                {usuario.email ? (
                  <Text style={styles.menuEmail} numberOfLines={1}>
                    {usuario.email}
                  </Text>
                ) : null}
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setMenuAbierto(false);
                onCerrarSesion();
              }}
              style={({ pressed }) => [styles.menuOpcion, pressed && styles.menuOpcionPresionada]}
            >
              <Icono nombre="log-out-outline" tamano={20} color={colors.rojo} />
              <Text style={styles.cerrarSesion}>Cerrar sesión</Text>
            </Pressable>
          </Aparecer>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  barra: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: margenBarraEstado,
    paddingBottom: espacio.s,
    paddingHorizontal: espacio.m,
    backgroundColor: colors.fondo,
    borderBottomWidth: 1,
    borderBottomColor: colors.borde,
  },
  perfil: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: '55%',
    paddingVertical: 4,
    paddingLeft: 4,
    paddingRight: 10,
    borderRadius: 999,
    backgroundColor: colors.superficie,
    borderWidth: 1,
    borderColor: colors.borde,
  },
  avatar: { backgroundColor: colors.azulClaro },
  avatarIniciales: { alignItems: 'center', justifyContent: 'center' },
  inicialesTexto: { color: colors.azul, fontWeight: '700' },
  nombre: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: colors.azul },
  fondoMenu: { flex: 1, backgroundColor: 'rgba(27,36,51,0.15)' },
  menu: {
    position: 'absolute',
    top: margenBarraEstado + 44,
    right: espacio.m,
    width: 260,
    backgroundColor: colors.superficie,
    borderRadius: radio.m,
    borderWidth: 1,
    borderColor: colors.borde,
    overflow: 'hidden',
    ...sombra,
  },
  menuCabecera: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: espacio.m },
  menuTextos: { flex: 1 },
  menuNombre: { fontSize: 15, fontWeight: '700', color: colors.texto },
  menuEmail: { fontSize: 13, color: colors.textoSuave, marginTop: 2 },
  menuOpcion: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, paddingHorizontal: espacio.m, borderTopWidth: 1, borderTopColor: colors.borde },
  menuOpcionPresionada: { backgroundColor: colors.rojoClaro },
  cerrarSesion: { fontSize: 15, fontWeight: '600', color: colors.rojo },
});
