import {
  type ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthService } from '../application/auth.service';
import type { ResultadoAcceso } from '../application/ports';
import { IS_PUBLIC, PERMISOS_REQUERIDOS } from './decorators';
import { PermissionsGuard } from './permissions.guard';

function contexto(metadata: Record<string, unknown>): ExecutionContext {
  const handler = () => undefined;
  for (const [k, v] of Object.entries(metadata))
    Reflect.defineMetadata(k, v, handler);
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({
      getRequest: () => ({ auth: { usuarioId: 'u1', sesionId: 's1' } }),
    }),
  } as unknown as ExecutionContext;
}

function guard(resultado: ResultadoAcceso) {
  const verificarAcceso = jest.fn().mockResolvedValue(resultado);
  const auth = { verificarAcceso } as unknown as AuthService;
  return {
    verificarAcceso,
    guard: new PermissionsGuard(auth, new Reflector()),
  };
}

describe('PermissionsGuard', () => {
  it('ruta pública: no consulta la base', async () => {
    const { guard: g, verificarAcceso } = guard('sin-sesion');
    await expect(g.canActivate(contexto({ [IS_PUBLIC]: true }))).resolves.toBe(
      true,
    );
    expect(verificarAcceso).not.toHaveBeenCalled();
  });

  it('consulta la base con los permisos del decorador y deja pasar si hay permiso', async () => {
    const { guard: g, verificarAcceso } = guard('permitido');
    await expect(
      g.canActivate(contexto({ [PERMISOS_REQUERIDOS]: ['cobrar'] })),
    ).resolves.toBe(true);
    expect(verificarAcceso).toHaveBeenCalledWith('u1', 's1', ['cobrar']);
  });

  it('sin decorador solo exige sesión viva (lista vacía)', async () => {
    const { guard: g, verificarAcceso } = guard('permitido');
    await g.canActivate(contexto({}));
    expect(verificarAcceso).toHaveBeenCalledWith('u1', 's1', []);
  });

  it('sin permiso → 403', async () => {
    const { guard: g } = guard('sin-permiso');
    await expect(
      g.canActivate(contexto({ [PERMISOS_REQUERIDOS]: ['usuarios'] })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('sesión revocada o usuario desactivado → 401', async () => {
    const { guard: g } = guard('sin-sesion');
    await expect(
      g.canActivate(contexto({ [PERMISOS_REQUERIDOS]: ['pedidos'] })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
