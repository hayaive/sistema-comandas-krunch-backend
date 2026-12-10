import { DataSource } from 'typeorm';
import { EsquemaInicial1765300000000 } from '../src/database/migrations/1765300000000-EsquemaInicial';
import { runSeed } from '../src/database/run-seed';
import { cargarEnvDePrueba, E2E_ADMIN } from './e2e-env';

/** Base de pruebas limpia en cada corrida: esquema vacío → migraciones → seed. */
export default async function globalSetup(): Promise<void> {
  const ds = new DataSource({
    type: 'postgres',
    url: cargarEnvDePrueba(),
    migrations: [EsquemaInicial1765300000000],
  });
  await ds.initialize();
  try {
    await ds.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await ds.runMigrations();
    await runSeed(ds, E2E_ADMIN);
  } finally {
    await ds.destroy();
  }
}
