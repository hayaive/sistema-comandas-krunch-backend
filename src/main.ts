import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import type { Env } from './config/env.validation';
import { aplicarSeguridadHttp } from './shared/infrastructure/http/seguridad';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  /* 1 MB: la foto del plato viaja en base64 (reducida a máx. 900 px). */
  app.useBodyParser('json', { limit: '1mb' });
  app.useBodyParser('urlencoded', { limit: '1mb', extended: true });
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  aplicarSeguridadHttp(app.getHttpAdapter().getInstance());

  const origins = config.get('CORS_ORIGIN', { infer: true });
  if (origins)
    app.enableCors({ origin: origins.split(',').map((o) => o.trim()) });
  app.enableShutdownHooks();

  if (config.get('NODE_ENV', { infer: true }) !== 'production') {
    const doc = new DocumentBuilder()
      .setTitle('Krunch API')
      .setDescription(
        'Sistema de comandas. Toda respuesta: { status, path, data, metadata }. ' +
          'Autenticación: Bearer <accessToken> de POST /auth/login.',
      )
      .addBearerAuth()
      .addSecurityRequirements('bearer')
      .build();
    SwaggerModule.setup('docs', app, () =>
      SwaggerModule.createDocument(app, doc),
    );
  }

  await app.listen(config.get('PORT', { infer: true }));
}

void bootstrap();
