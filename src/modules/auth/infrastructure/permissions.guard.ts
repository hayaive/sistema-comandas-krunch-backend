import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permiso } from '../../../shared/domain/permiso';
import { AuthService } from '../application/auth.service';
import {
  type AuthenticatedRequest,
  IS_PUBLIC,
  PERMISOS_REQUERIDOS,
} from './decorators';

/**
 * Guard global que corre después del JWT. Consulta la base en cada request
 * (los permisos NO viajan en el token): desactivar a alguien, cerrar su sesión
 * o cambiarle el rol surte efecto de inmediato.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets))
      return true;

    const requeridos =
      this.reflector.getAllAndOverride<Permiso[]>(
        PERMISOS_REQUERIDOS,
        targets,
      ) ?? [];
    const { auth } = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const acceso = await this.auth.verificarAcceso(
      auth.usuarioId,
      auth.sesionId,
      requeridos,
    );
    if (acceso === 'sin-sesion') {
      throw new UnauthorizedException(
        'La sesión fue cerrada o el usuario está desactivado',
      );
    }
    if (acceso === 'sin-permiso') {
      throw new ForbiddenException({
        message: 'No tienes permiso para esta acción',
        details: { requiereAlgunoDe: requeridos },
      });
    }
    return true;
  }
}
