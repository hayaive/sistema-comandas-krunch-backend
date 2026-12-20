import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { type Env, validateEnv } from './config/env.validation';
import './database/pg-types';
import { AuthModule } from './modules/auth/auth.module';
import { JwtAuthGuard } from './modules/auth/infrastructure/jwt-auth.guard';
import { PermissionsGuard } from './modules/auth/infrastructure/permissions.guard';
import { CatalogoModule } from './modules/catalogo/catalogo.module';
import { ConfiguracionModule } from './modules/configuracion/configuracion.module';
import { JornadasModule } from './modules/jornadas/jornadas.module';
import { MetodosPagoModule } from './modules/metodos-pago/metodos-pago.module';
import { PagosModule } from './modules/pagos/pagos.module';
import { PedidosModule } from './modules/pedidos/pedidos.module';
import { RolesModule } from './modules/roles/roles.module';
import { SesionesModule } from './modules/sesiones/sesiones.module';
import { TasaModule } from './modules/tasa/tasa.module';
import { UsuariosModule } from './modules/usuarios/usuarios.module';
import { AllExceptionsFilter } from './shared/infrastructure/http/all-exceptions.filter';
import { HealthController } from './shared/infrastructure/http/health.controller';
import { ResponseInterceptor } from './shared/infrastructure/http/response.interceptor';
import { SeguridadInterceptor } from './shared/infrastructure/http/seguridad';
import { validationPipe } from './shared/infrastructure/http/validation';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        type: 'postgres',
        url: config.get('DATABASE_URL', { infer: true }),
        autoLoadEntities: true,
        synchronize: false, // el esquema lo manejan las migraciones (triggers, índices parciales)
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => [
        {
          name: 'default',
          ttl: 60_000,
          limit: config.get('THROTTLE_LIMIT', { infer: true }),
        },
      ],
    }),
    AuthModule,
    UsuariosModule,
    RolesModule,
    SesionesModule,
    CatalogoModule,
    MetodosPagoModule,
    PedidosModule,
    PagosModule,
    JornadasModule,
    TasaModule,
    ConfiguracionModule,
  ],
  controllers: [HealthController],
  providers: [
    // Orden de los guards: rate limit → JWT → permisos (consulta a la base).
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_PIPE, useValue: validationPipe },
    {
      provide: APP_INTERCEPTOR,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new SeguridadInterceptor(
          config.get('NODE_ENV', { infer: true }) === 'production',
        ),
    },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
