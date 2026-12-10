import type { EntityManager } from 'typeorm';
import { one } from './sql';

/* Regla de la app (data-model.md): el sistema nunca se queda sin un usuario
   activo con el permiso `usuarios`. Usuarios y roles la verifican dentro de su
   transacción, después de aplicar el cambio, y abortan si no se cumple. */

// ponytail: lock global por advisory lock; basta con ~10 usuarios y cambios esporádicos.
const LOCK_KEY = 4_201_001;

export async function bloquearInvarianteAdmin(m: EntityManager): Promise<void> {
  await m.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);
}

export async function contarAdministradoresActivos(
  m: EntityManager,
): Promise<number> {
  const r = await one<{ n: number }>(
    m,
    `SELECT count(*)::int AS n
       FROM usuarios u
       JOIN rol_permisos rp ON rp.rol_id = u.rol_id AND rp.permiso_clave = 'usuarios'
      WHERE u.activo`,
  );
  return r?.n ?? 0;
}
