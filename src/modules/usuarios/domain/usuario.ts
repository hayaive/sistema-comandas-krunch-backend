import { ConflictError } from '../../../shared/domain/errors';

/** Mismo formato que el CHECK de `usuarios.username`. */
export const USERNAME_REGEX = /^[a-z0-9._-]{3,32}$/;

/** La base guarda el username en minúsculas: se normaliza antes de insertar y de buscar. */
export const normalizarUsername = (raw: string): string =>
  raw.trim().toLowerCase();

export interface UsuarioVista {
  id: string;
  username: string;
  nombre: string;
  activo: boolean;
  creadoEl: Date;
  rol: { id: string; nombre: string };
  ultimaSesion: Date | null;
}

/**
 * Regla de la app (data-model.md): nunca puede quedar el sistema sin un usuario
 * activo con el permiso `usuarios`; si no, nadie podría volver a administrarlo.
 */
export function asegurarAdministradorActivo(
  administradoresActivos: number,
): void {
  if (administradoresActivos < 1) {
    throw new ConflictError(
      'El sistema debe conservar al menos un usuario activo con el permiso «usuarios»',
    );
  }
}
