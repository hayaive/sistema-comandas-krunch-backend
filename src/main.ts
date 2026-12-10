import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import type { Env } from './config/env.validation';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get<ConfigService<Env, true>>(ConfigService);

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
