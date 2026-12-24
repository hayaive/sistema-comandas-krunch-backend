import { plainToInstance } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

/** Variables de entorno de la API. Se validan al arrancar: si falta algo, no arranca. */
export class Env {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV: string = 'development';

  @IsInt()
  @Min(1)
  PORT: number = 3100;

  @IsString()
  @MinLength(1)
  DATABASE_URL: string;

  @IsString()
  @MinLength(32, { message: 'JWT_SECRET debe tener al menos 32 caracteres' })
  JWT_SECRET: string;

  @IsInt()
  @Min(60)
  JWT_ACCESS_TTL_SECONDS: number = 900;

  @IsInt()
  @Min(1)
  REFRESH_TTL_DAYS: number = 7;

  @IsInt()
  @Min(1)
  THROTTLE_LIMIT: number = 100;

  @IsOptional()
  @IsString()
  CORS_ORIGIN?: string;

  /**
   * Guarda del reinicio de datos (TRUNCATE): REACTIVADA TEMPORALMENTE por
   * defecto (2026-12-20) para la limpieza de pruebas sin tocar el VPS;
   * solo «false» explícito la apaga. Tras la limpieza se revierte con otro
   * PR a deshabilitado por defecto (guarda dura de la auditoría).
   */
  @IsIn(['true', 'false'])
  ALLOW_DATA_RESET: string = 'false';
}

export function validateEnv(raw: Record<string, unknown>): Env {
  const env = plainToInstance(Env, raw, { enableImplicitConversion: true });
  const errors = validateSync(env);
  if (errors.length > 0) {
    const detalle = errors
      .map(
        (e) =>
          `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`,
      )
      .join('; ');
    throw new Error(`Variables de entorno inválidas → ${detalle}`);
  }
  return env;
}
