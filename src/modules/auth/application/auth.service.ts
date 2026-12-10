import { Injectable } from '@nestjs/common';
import {
  NotFoundError,
  UnauthenticatedError,
} from '../../../shared/domain/errors';
import type { Permiso } from '../../../shared/domain/permiso';
import { normalizarUsername } from '../../usuarios/domain/usuario';
import {
  formatearRefreshToken,
  generarSecreto,
  hashSecreto,
  parsearRefreshToken,
} from '../domain/refresh-token';
import {
  AccessTokenIssuer,
  AuthRepository,
  AuthSettings,
  PasswordHasher,
  type Perfil,
  type ResultadoAcceso,
} from './ports';

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

export interface ClienteHttp {
  ip: string | null;
  userAgent: string | null;
}

const CREDENCIALES_INVALIDAS = 'Usuario o contraseña incorrectos';
const DIA_MS = 86_400_000;

@Injectable()
export class AuthService {
  /** Hash de relleno: si el usuario no existe se verifica igual, para no revelar por tiempo qué usernames existen. */
  private hashDeRelleno?: Promise<string>;

  constructor(
    private readonly repo: AuthRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: AccessTokenIssuer,
    private readonly settings: AuthSettings,
  ) {}

  async login(
    username: string,
    password: string,
    cliente: ClienteHttp,
  ): Promise<Tokens & { usuario: Perfil }> {
    const cred = await this.repo.buscarCredenciales(
      normalizarUsername(username),
    );
    this.hashDeRelleno ??= this.hasher.hash(generarSecreto());
    const passwordOk = await this.hasher.verify(
      cred?.passwordHash ?? (await this.hashDeRelleno),
      password,
    );
    if (!cred || !passwordOk || !cred.activo)
      throw new UnauthenticatedError(CREDENCIALES_INVALIDAS);

    const secreto = generarSecreto();
    const sesionId = await this.repo.crearSesion({
      usuarioId: cred.id,
      ip: cliente.ip,
      userAgent: cliente.userAgent,
      refreshTokenHash: hashSecreto(secreto),
      expiraEl: new Date(Date.now() + this.settings.refreshTtlDays * DIA_MS),
    });
    const tokens = await this.emitir(cred.id, sesionId, secreto);
    return { ...tokens, usuario: await this.me(cred.id) };
  }

  /** Rotación en la misma fila de `sesiones` (data-model.md). */
  async refresh(refreshToken: string): Promise<Tokens> {
    const token = parsearRefreshToken(refreshToken);
    if (!token) throw new UnauthenticatedError('Refresh token inválido');
    const hashViejo = hashSecreto(token.secreto);
    const secretoNuevo = generarSecreto();
    const usuarioId = await this.repo.rotarSesion(
      token.sesionId,
      hashViejo,
      hashSecreto(secretoNuevo),
    );
    if (!usuarioId) {
      await this.repo.revocarPorReuso(token.sesionId, hashViejo);
      throw new UnauthenticatedError(
        'Refresh token inválido, expirado o revocado',
      );
    }
    return this.emitir(usuarioId, token.sesionId, secretoNuevo);
  }

  logout(usuarioId: string, sesionId: string): Promise<void> {
    return this.repo.revocarSesion(sesionId, usuarioId);
  }

  async me(usuarioId: string): Promise<Perfil> {
    const perfil = await this.repo.perfil(usuarioId);
    if (!perfil) throw new NotFoundError('Usuario no encontrado');
    return perfil;
  }

  verificarAcceso(
    usuarioId: string,
    sesionId: string,
    permisos: readonly Permiso[],
  ): Promise<ResultadoAcceso> {
    return this.repo.verificarAcceso(usuarioId, sesionId, permisos);
  }

  private async emitir(
    usuarioId: string,
    sesionId: string,
    secreto: string,
  ): Promise<Tokens> {
    return {
      accessToken: await this.tokens.issue({ sub: usuarioId, sid: sesionId }),
      refreshToken: formatearRefreshToken({ sesionId, secreto }),
      tokenType: 'Bearer',
      expiresIn: this.tokens.ttlSeconds,
    };
  }
}
