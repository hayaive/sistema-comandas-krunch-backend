import { DataSource } from 'typeorm';
import { EsquemaInicial1765300000000 } from '../src/database/migrations/1765300000000-EsquemaInicial';
import { PedidoEditado1765400000000 } from '../src/database/migrations/1765400000000-PedidoEditado';
import { TasaOrigen1765500000000 } from '../src/database/migrations/1765500000000-TasaOrigen';
import { CategoriaIcono1765600000000 } from '../src/database/migrations/1765600000000-CategoriaIcono';
import { PlatoFotos1765700000000 } from '../src/database/migrations/1765700000000-PlatoFotos';
import { PagoMixto1765800000000 } from '../src/database/migrations/1765800000000-PagoMixto';
import { NumerosSecuenciales1765900000000 } from '../src/database/migrations/1765900000000-NumerosSecuenciales';
import { MonedaPlato1766000000000 } from '../src/database/migrations/1766000000000-MonedaPlato';
import { VueltoCobro1766100000000 } from '../src/database/migrations/1766100000000-VueltoCobro';
import { IdempotenciaPedido1766200000000 } from '../src/database/migrations/1766200000000-IdempotenciaPedido';
import { PerfilesTvStock1766300000000 } from '../src/database/migrations/1766300000000-PerfilesTvStock';
import { runSeed } from '../src/database/run-seed';
import { cargarEnvDePrueba, E2E_ADMIN } from './e2e-env';

/**
 * Base de pruebas limpia en cada corrida: esquema vacío → TODAS las
 * migraciones (antes solo corría la inicial y la suite quedó rota cuando
 * el esquema creció: moneda por plato, números secuenciales, vuelto…) →
 * seed.
 */
export default async function globalSetup(): Promise<void> {
  const ds = new DataSource({
    type: 'postgres',
    url: cargarEnvDePrueba(),
    migrations: [
      EsquemaInicial1765300000000,
      PedidoEditado1765400000000,
      TasaOrigen1765500000000,
      CategoriaIcono1765600000000,
      PlatoFotos1765700000000,
      PagoMixto1765800000000,
      NumerosSecuenciales1765900000000,
      MonedaPlato1766000000000,
      VueltoCobro1766100000000,
      IdempotenciaPedido1766200000000,
      PerfilesTvStock1766300000000,
    ],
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
