/** Copia sin las claves `undefined` (para PATCH parciales). */
export function definidos<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== undefined),
  ) as Partial<T>;
}
