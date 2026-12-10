import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { isIP } from 'node:net';
import { AuthService, type ClienteHttp } from '../application/auth.service';
import { RefreshDto, LoginDto } from './auth.dto';
import { CurrentUser, Public, type SesionActual } from './decorators';

/** Límite estricto del login: 5 intentos por minuto por IP. */
export const LOGIN_LIMIT_POR_MINUTO = 5;

function clienteDe(req: Request): ClienteHttp {
  const ip = req.ip && isIP(req.ip) ? req.ip : null;
  return { ip, userAgent: req.get('user-agent')?.slice(0, 512) ?? null };
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { limit: LOGIN_LIMIT_POR_MINUTO, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login')
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.login(dto.username, dto.password, clienteDe(req));
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  /** Revoca la sesión del access token actual. */
  @HttpCode(200)
  @Post('logout')
  async logout(@CurrentUser() sesion: SesionActual) {
    await this.auth.logout(sesion.usuarioId, sesion.sesionId);
    return null;
  }

  @Get('me')
  me(@CurrentUser() sesion: SesionActual) {
    return this.auth.me(sesion.usuarioId);
  }
}
