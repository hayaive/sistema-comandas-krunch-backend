import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import type { Permiso } from '../../../shared/domain/permiso';
import type { RolVista } from '../domain/rol';

export interface PermisoInfo {
  clave: Permiso;
  etiqueta: string;
  corto: string;
  orden: number;
}

export interface RolesTx {
  /** Lee el rol bloqueando su fila hasta el final de la transacción. */
  obtenerBloqueado(id: string): Promise<RolVista | null>;
  crear(nombre: string, permisos: Permiso[]): Promise<string>;
  renombrar(id: string, nombre: string): Promise<void>;
  reemplazarPermisos(id: string, permisos: Permiso[]): Promise<void>;
  borrar(id: string): Promise<void>;
  contarAdministradoresActivos(): Promise<number>;
}

export abstract class RolesRepository {
  abstract listar(page: PageRequest): Promise<Paginated<RolVista>>;
  abstract obtener(id: string): Promise<RolVista | null>;
  abstract catalogoPermisos(): Promise<PermisoInfo[]>;
  abstract transaccion<T>(fn: (tx: RolesTx) => Promise<T>): Promise<T>;
}
