import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Permiso } from '../../../shared/domain/permiso';

export const IS_PUBLIC = 'krunch:public';
export const PERMISOS_REQUERIDOS = 'krunch:permisos';

/** Ruta sin autenticación (login, refresh, vista TV). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Exige AL MENOS UNO de los permisos indicados (igual que las pestañas de la UI). */
export const RequirePermissions = (...permisos: Permiso[]) =>
  SetMetadata(PERMISOS_REQUERIDOS, permisos);

export interface SesionActual {
  usuarioId: string;
  sesionId: string;
}

export interface AuthenticatedRequest extends Request {
  auth: SesionActual;
}

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): SesionActual =>
    ctx.switchToHttp().getRequest<AuthenticatedRequest>().auth,
);
