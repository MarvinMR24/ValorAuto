/**
 * Sesión de ValorAuto con Supabase Auth (login con Google).
 *
 * Flujo:
 * 1. Supabase arma la URL de Google (PKCE) con redirectTo = valorauto://auth-callback.
 * 2. Se abre en la sesión de autenticación del sistema; Google vuelve a Supabase y Supabase
 *    redirige a valorauto://auth-callback?code=…
 * 3. La sesión de autenticación intercepta esa dirección y se cierra; el code se canjea por la
 *    sesión, que se guarda en AsyncStorage y se renueva sola.
 *
 * Se usa siempre el esquema propio (no exp://<ip>:8081/--/… de Expo Go) porque es fijo: no
 * depende de la IP de la red, y Supabase lo tiene permitido (Authentication → URL Configuration,
 * valorauto://**). En iOS, ASWebAuthenticationSession lo intercepta aunque la app que corre sea
 * Expo Go; en Android con Expo Go no, pero sí en la app instalada (el esquema está en app.json). EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_KEY (publishable)
 * son públicas: van dentro de la app. Nunca poner aquí la service_role / secret key.
 */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type Session } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';

const REDIRECCION_LOGIN = 'valorauto://auth-callback';
import * as WebBrowser from 'expo-web-browser';

// En web cierra la ventana emergente del login al volver (en iOS/Android no hace nada).
WebBrowser.maybeCompleteAuthSession();

export const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '',
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  }
);

// Renovar el token solo con la app en primer plano (recomendación de Supabase para React Native).
AppState.addEventListener('change', (estado) => {
  if (estado === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

export class LoginError extends Error {}

/**
 * Abre el login de Google. Devuelve true si quedó la sesión iniciada y false si el
 * usuario cerró el navegador sin terminar. Lanza LoginError si algo falla.
 */
export async function iniciarSesionConGoogle(): Promise<boolean> {
  const redirectTo = REDIRECCION_LOGIN;
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
  });
  if (error || !data?.url) {
    console.warn('[auth] signInWithOAuth falló:', error);
    throw new LoginError('No se pudo iniciar el login con Google. Revisa tu conexión e inténtalo de nuevo.');
  }

  const resultado = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (resultado.type !== 'success') return false;

  const { queryParams } = Linking.parse(resultado.url);
  if (queryParams?.error) {
    console.warn('[auth] Supabase devolvió un error:', queryParams.error_description ?? queryParams.error);
    throw new LoginError('Google no autorizó el inicio de sesión. Inténtalo de nuevo.');
  }
  const code = typeof queryParams?.code === 'string' ? queryParams.code : null;
  if (!code) {
    console.warn('[auth] La URL de retorno no trae code:', resultado.url);
    throw new LoginError('El inicio de sesión no se completó. Inténtalo de nuevo.');
  }

  const { error: errorCanje } = await supabase.auth.exchangeCodeForSession(code);
  if (errorCanje) {
    console.warn('[auth] exchangeCodeForSession falló:', errorCanje);
    throw new LoginError('No se pudo completar el inicio de sesión. Inténtalo de nuevo.');
  }
  return true;
}

export async function cerrarSesion(): Promise<void> {
  await supabase.auth.signOut();
}

/** Token de la sesión actual para el backend (Authorization: Bearer …), o null. */
export async function tokenDeSesion(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export type Usuario = { nombre: string; email: string | null; foto: string | null };

export function usuarioDe(sesion: Session): Usuario {
  const meta = sesion.user.user_metadata ?? {};
  const email = sesion.user.email ?? null;
  return {
    nombre: meta.full_name || meta.name || email || 'Usuario',
    email,
    foto: meta.avatar_url || meta.picture || null,
  };
}

/** Sesión actual y si todavía se está leyendo la guardada en el teléfono. */
export function useSesion(): { sesion: Session | null; cargando: boolean } {
  const [sesion, setSesion] = useState<Session | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vigente = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!vigente) return;
      setSesion(data.session);
      setCargando(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_evento, nueva) => setSesion(nueva));
    return () => {
      vigente = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return { sesion, cargando };
}
