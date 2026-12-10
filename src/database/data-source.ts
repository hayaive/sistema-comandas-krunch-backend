import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import './pg-types';

/* DataSource del CLI de TypeORM (migraciones) y del seed. La API usa la
   configuración de TypeOrmModule en app.module.ts. */
if (existsSync('.env')) process.loadEnvFile('.env');

export function crearDataSource(url = process.env.DATABASE_URL): DataSource {
  if (!url) throw new Error('Falta DATABASE_URL');
  return new DataSource({
    type: 'postgres',
    url,
    migrations: [join(__dirname, 'migrations', '*.{ts,js}')],
  });
}

export default crearDataSource();
