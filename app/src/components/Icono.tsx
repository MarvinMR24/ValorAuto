/**
 * Íconos de la app: Ionicons (@expo/vector-icons). Un solo set para que todo se vea igual.
 * Nada de emojis ni caracteres sueltos como flechas.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { colors } from '../theme';

export type NombreIcono = ComponentProps<typeof Ionicons>['name'];

export default function Icono({
  nombre,
  tamano = 20,
  color = colors.azulAccion,
}: {
  nombre: NombreIcono;
  tamano?: number;
  color?: string;
}) {
  return <Ionicons name={nombre} size={tamano} color={color} />;
}
