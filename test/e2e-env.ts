import { existsSync } from 'node:fs';
import { join } from 'node:path';

/* Los e2e corren contra la base `krunch_test` del Postgres de docker-compose
   (DATABASE_URL_TEST), nunca contra la de desarrollo. */
export const E2E_ADMIN = { username: 'admin', password: 'e2e-admin-password' };

export function cargarEnvDePrueba(): string {
  const envFile = join(__dirname, '..', '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('Falta DATABASE_URL_TEST (ver .env.example)');
  if (!/_test(\?|$)/.test(url))
    throw new Error('DATABASE_URL_TEST debe apuntar a una base *_test');
  process.env.DATABASE_URL = url;
  process.env.NODE_ENV = 'test';
  process.env.ALLOW_DATA_RESET = 'false';
  return url;
}

cargarEnvDePrueba();
