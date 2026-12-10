import type { EntityManager } from 'typeorm';

type Queryable = Pick<EntityManager, 'query'>;

/**
 * SQL parametrizado. Para UPDATE/DELETE el driver de Postgres de TypeORM devuelve
 * `[filas, cantidad]`; aquí siempre se devuelven solo las filas (las de RETURNING).
 */
export async function rows<T>(
  db: Queryable,
  query: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result: unknown = await db.query(query, params);
  if (Array.isArray(result) && Array.isArray(result[0]))
    return result[0] as T[];
  return result as T[];
}

export async function one<T>(
  db: Queryable,
  query: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  return (await rows<T>(db, query, params))[0];
}
