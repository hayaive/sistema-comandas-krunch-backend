import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as argon2 from 'argon2';
import type { DataSource } from 'typeorm';
import {
  normalizarUsername,
  USERNAME_REGEX,
} from '../modules/usuarios/domain/usuario';
import { one } from '../shared/infrastructure/typeorm/sql';

const SEED_SQL = join(__dirname, '..', '..', 'database', 'seed.sql');

export interface AdminInicial {
  username: string;
  password: string;
}

/**
 * Idempotente: carga seed.sql solo si la base está vacía (sin permisos) y crea el
 * admin inicial solo si no hay ningún usuario.
 */
export async function runSeed(
  ds: DataSource,
  admin: AdminInicial,
): Promise<string[]> {
  const hecho: string[] = [];
  const permisos = await one<{ n: number }>(
    ds,
    'SELECT count(*)::int AS n FROM permisos',
  );
  if (permisos?.n === 0) {
    await ds.query(readFileSync(SEED_SQL, 'utf8'));
    hecho.push('seed.sql aplicado');
  }

  const usuarios = await one<{ n: number }>(
    ds,
    'SELECT count(*)::int AS n FROM usuarios',
  );
  if (usuarios?.n === 0) {
    const username = normalizarUsername(admin.username);
    if (!USERNAME_REGEX.test(username)) {
      throw new Error(
        'ADMIN_USERNAME inválido: 3–32 caracteres a-z, 0-9, punto, guion o guion bajo',
      );
    }
    if (admin.password.length < 8)
      throw new Error('ADMIN_PASSWORD debe tener al menos 8 caracteres');
    const hash = await argon2.hash(admin.password, { type: argon2.argon2id });
    await ds.query(
      `INSERT INTO usuarios (username, nombre, password_hash, rol_id)
       SELECT $1, 'Administrador', $2, id FROM roles WHERE nombre = 'Admin'`,
      [username, hash],
    );
    hecho.push(`admin inicial «${username}» creado`);
  }
  return hecho;
}
