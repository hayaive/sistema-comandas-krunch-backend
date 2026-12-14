import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import type { UsuarioVista } from '../domain/usuario';

export interface NuevoUsuario {
  username: string;
  nombre: string;
  passwordHash: string;
  rolId: string;
}

export interface CambiosUsuario {
  nombre?: string;
  rolId?: string;
  activo?: boolean;
  passwordHash?: string;
}

/** Operaciones dentro de la transacción que protege la regla «siempre un admin activo». */
export interface UsuariosTx {
  existeRol(rolId: string): Promise<boolean>;
  crear(usuario: NuevoUsuario): Promise<string>;
  /** false si el usuario no existe. */
  actualizar(id: string, cambios: CambiosUsuario): Promise<boolean>;
  revocarSesiones(usuarioId: string): Promise<void>;
  /** 'ok' eliminado · 'no-existe' · 'historial' si firmó pedidos/cobros/cierres/tasa. */
  eliminar(id: string): Promise<'ok' | 'no-existe' | 'historial'>;
  contarAdministradoresActivos(): Promise<number>;
}

export abstract class UsuariosRepository {
  abstract listar(page: PageRequest): Promise<Paginated<UsuarioVista>>;
  abstract obtener(id: string): Promise<UsuarioVista | null>;
  abstract transaccion<T>(fn: (tx: UsuariosTx) => Promise<T>): Promise<T>;
}
