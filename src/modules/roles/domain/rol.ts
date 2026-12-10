import { ConflictError } from '../../../shared/domain/errors';
import type { Permiso } from '../../../shared/domain/permiso';

export const ROL_ADMIN = 'Admin';

export interface RolVista {
  id: string;
  nombre: string;
  esSistema: boolean;
  permisos: Permiso[];
  /** Usuarios que tienen asignado el rol. */
  usuarios: number;
  creadoEl: Date;
}

export interface CambiosRol {
  nombre?: string;
  permisos?: Permiso[];
}

/**
 * Roles de sistema (Mesero, Caja, Admin): no se renombran ni se borran.
 * Admin conserva siempre los 9 permisos.
 */
export function validarCambioRol(rol: RolVista, cambios: CambiosRol): void {
  if (
    rol.esSistema &&
    cambios.nombre !== undefined &&
    cambios.nombre !== rol.nombre
  ) {
    throw new ConflictError('Los roles de sistema no se pueden renombrar');
  }
  if (
    rol.esSistema &&
    rol.nombre === ROL_ADMIN &&
    cambios.permisos !== undefined
  ) {
    throw new ConflictError('El rol Admin conserva siempre todos los permisos');
  }
}

export function validarBorradoRol(rol: RolVista): void {
  if (rol.esSistema)
    throw new ConflictError('Los roles de sistema no se pueden borrar');
  if (rol.usuarios > 0) {
    throw new ConflictError(
      `El rol está asignado a ${rol.usuarios} usuario(s): reasígnalos antes de borrarlo`,
    );
  }
}

/** ¿El cambio le quita el permiso `usuarios` al rol? (entonces hay que verificar la regla del admin). */
export const quitaPermisoUsuarios = (
  antes: Permiso[],
  despues: Permiso[] | undefined,
): boolean =>
  despues !== undefined &&
  antes.includes('usuarios') &&
  !despues.includes('usuarios');
