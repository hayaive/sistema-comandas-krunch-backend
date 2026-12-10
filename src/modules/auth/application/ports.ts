import type { Permiso } from '../../../shared/domain/permiso';

export interface Credenciales {
  id: string;
  passwordHash: string;
  activo: boolean;
}

export interface Perfil {
  id: string;
  username: string;
  nombre: string;
  rol: { id: string; nombre: string };
  permisos: Permiso[];
}

export type ResultadoAcceso = 'permitido' | 'sin-sesion' | 'sin-permiso';

export interface NuevaSesion {
  usuarioId: string;
  ip: string | null;
  userAgent: string | null;
  refreshTokenHash: string;
  expiraEl: Date;
}

export abstract class AuthRepository {
  abstract buscarCredenciales(username: string): Promise<Credenciales | null>;
  /** Inserta la sesión (una fila por login) y devuelve su id. */
  abstract crearSesion(sesion: NuevaSesion): Promise<string>;
  /** Rota el hash si la sesión está viva, el hash coincide y el usuario está activo. Devuelve el usuario_id. */
  abstract rotarSesion(
    sesionId: string,
    hashViejo: string,
    hashNuevo: string,
  ): Promise<string | null>;
  /** Reuso de un refresh viejo: la sesión existe con otro hash → se revoca. */
  abstract revocarPorReuso(
    sesionId: string,
    hashPresentado: string,
  ): Promise<void>;
  abstract revocarSesion(sesionId: string, usuarioId: string): Promise<void>;
  abstract perfil(usuarioId: string): Promise<Perfil | null>;
  /** Usuario activo + sesión no revocada + (si se piden) al menos uno de los permisos. */
  abstract verificarAcceso(
    usuarioId: string,
    sesionId: string,
    permisos: readonly Permiso[],
  ): Promise<ResultadoAcceso>;
}

export abstract class PasswordHasher {
  abstract hash(password: string): Promise<string>;
  abstract verify(hash: string, password: string): Promise<boolean>;
}

export interface AccessTokenPayload {
  sub: string; // usuario_id
  sid: string; // sesion_id
}

export abstract class AccessTokenIssuer {
  abstract readonly ttlSeconds: number;
  abstract issue(payload: AccessTokenPayload): Promise<string>;
}

/** Valores de configuración que necesitan los casos de uso de auth. */
export class AuthSettings {
  constructor(readonly refreshTtlDays: number) {}
}
