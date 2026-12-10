import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { Env } from '../../config/env.validation';
import { AuthService } from './application/auth.service';
import {
  AccessTokenIssuer,
  AuthRepository,
  AuthSettings,
  PasswordHasher,
} from './application/ports';
import { Argon2PasswordHasher } from './infrastructure/argon2-password-hasher';
import { AuthController } from './infrastructure/auth.controller';
import { JwtAccessTokenIssuer } from './infrastructure/jwt-access-token-issuer';
import { TypeormAuthRepository } from './infrastructure/typeorm-auth.repository';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('JWT_SECRET', { infer: true }),
        signOptions: {
          algorithm: 'HS256',
          expiresIn: config.get('JWT_ACCESS_TTL_SECONDS', { infer: true }),
        },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    { provide: AuthRepository, useClass: TypeormAuthRepository },
    { provide: PasswordHasher, useClass: Argon2PasswordHasher },
    { provide: AccessTokenIssuer, useClass: JwtAccessTokenIssuer },
    {
      provide: AuthSettings,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new AuthSettings(config.get('REFRESH_TTL_DAYS', { infer: true })),
    },
  ],
  // JwtModule y AuthService los usan los guards globales registrados en AppModule.
  exports: [AuthService, PasswordHasher, JwtModule],
})
export class AuthModule {}
