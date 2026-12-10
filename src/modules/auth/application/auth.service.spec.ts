import { UnauthenticatedError } from '../../../shared/domain/errors';
import {
  formatearRefreshToken,
  generarSecreto,
  hashSecreto,
} from '../domain/refresh-token';
import { AuthService } from './auth.service';
import {
  AccessTokenIssuer,
  AuthRepository,
  AuthSettings,
  PasswordHasher,
} from './ports';

const SESION = '6f1c1d2e-3b4a-4c5d-8e9f-0a1b2c3d4e5f';
const perfil = {
  id: 'u1',
  username: 'ana',
  nombre: 'Ana',
  rol: { id: 'r1', nombre: 'Caja' },
  permisos: ['cobrar' as const],
};

function setup(
  cred: { id: string; passwordHash: string; activo: boolean } | null,
) {
  const repo: jest.Mocked<AuthRepository> = {
    buscarCredenciales: jest.fn().mockResolvedValue(cred),
    crearSesion: jest.fn().mockResolvedValue(SESION),
    rotarSesion: jest.fn(),
    revocarPorReuso: jest.fn(),
    revocarSesion: jest.fn(),
    perfil: jest.fn().mockResolvedValue(perfil),
    verificarAcceso: jest.fn(),
  };
  const hasher: jest.Mocked<PasswordHasher> = {
    hash: jest.fn().mockResolvedValue('$argon2id$relleno'),
    verify: jest.fn((hash: string, pass: string) =>
      Promise.resolve(hash === 'h-ok' && pass === 'bien'),
    ),
  };
  const issuer: AccessTokenIssuer = {
    ttlSeconds: 900,
    issue: () => Promise.resolve('jwt'),
  };
  return {
    repo,
    hasher,
    service: new AuthService(repo, hasher, issuer, new AuthSettings(7)),
  };
}

const cliente = { ip: '127.0.0.1', userAgent: 'jest' };

describe('AuthService', () => {
  it('login correcto crea una sesión y devuelve tokens + perfil', async () => {
    const { service, repo } = setup({
      id: 'u1',
      passwordHash: 'h-ok',
      activo: true,
    });
    const r = await service.login('  ANA ', 'bien', cliente);
    expect(repo.buscarCredenciales).toHaveBeenCalledWith('ana');
    expect(repo.crearSesion).toHaveBeenCalledWith(
      expect.objectContaining({ usuarioId: 'u1', ip: '127.0.0.1' }),
    );
    expect(r.refreshToken.startsWith(`${SESION}.`)).toBe(true);
    expect(r).toMatchObject({
      accessToken: 'jwt',
      tokenType: 'Bearer',
      expiresIn: 900,
      usuario: perfil,
    });
  });

  it('password incorrecto, usuario inexistente o desactivado → 401 y sin sesión', async () => {
    for (const cred of [
      { id: 'u1', passwordHash: 'h-ok', activo: true, pass: 'mal' },
      { id: 'u1', passwordHash: 'h-ok', activo: false, pass: 'bien' },
    ]) {
      const { service, repo } = setup(cred);
      await expect(
        service.login('ana', cred.pass, cliente),
      ).rejects.toBeInstanceOf(UnauthenticatedError);
      expect(repo.crearSesion).not.toHaveBeenCalled();
    }
    const { service, hasher } = setup(null);
    await expect(
      service.login('nadie', 'bien', cliente),
    ).rejects.toBeInstanceOf(UnauthenticatedError);
    expect(hasher.verify).toHaveBeenCalledWith('$argon2id$relleno', 'bien'); // tiempo constante
  });

  it('refresh rota el hash dentro de la misma sesión', async () => {
    const { service, repo } = setup(null);
    repo.rotarSesion.mockResolvedValue('u1');
    const secreto = generarSecreto();
    const r = await service.refresh(
      formatearRefreshToken({ sesionId: SESION, secreto }),
    );
    expect(repo.rotarSesion).toHaveBeenCalledWith(
      SESION,
      hashSecreto(secreto),
      expect.any(String),
    );
    expect(r.refreshToken.startsWith(`${SESION}.`)).toBe(true);
    expect(r.refreshToken).not.toContain(secreto);
  });

  it('refresh con un token ya rotado → revoca la sesión por reuso y responde 401', async () => {
    const { service, repo } = setup(null);
    repo.rotarSesion.mockResolvedValue(null);
    const secreto = generarSecreto();
    await expect(
      service.refresh(formatearRefreshToken({ sesionId: SESION, secreto })),
    ).rejects.toBeInstanceOf(UnauthenticatedError);
    expect(repo.revocarPorReuso).toHaveBeenCalledWith(
      SESION,
      hashSecreto(secreto),
    );
  });
});
