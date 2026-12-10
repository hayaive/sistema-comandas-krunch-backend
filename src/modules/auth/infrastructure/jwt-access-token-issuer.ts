import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Env } from '../../../config/env.validation';
import {
  AccessTokenIssuer,
  type AccessTokenPayload,
} from '../application/ports';

@Injectable()
export class JwtAccessTokenIssuer extends AccessTokenIssuer {
  readonly ttlSeconds: number;

  constructor(
    private readonly jwt: JwtService,
    config: ConfigService<Env, true>,
  ) {
    super();
    this.ttlSeconds = config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
  }

  issue(payload: AccessTokenPayload): Promise<string> {
    return this.jwt.signAsync({ ...payload });
  }
}
