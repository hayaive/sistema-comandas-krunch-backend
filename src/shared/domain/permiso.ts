/* Catálogo fijo de permisos: el mismo de la tabla `permisos` y de
   sistema/src/lib/perms.ts. Un permiso nuevo llega por migración y se agrega aquí. */
export const PERMISOS = [
  'pedidos',
  'cocina',
  'cobrar',
  'cierre',
  'cifras',
  'platos',
  'tasa',
  'tv',
  'usuarios',
] as const;

export type Permiso = (typeof PERMISOS)[number];
