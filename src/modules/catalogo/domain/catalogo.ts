export interface Categoria {
  id: string;
  nombre: string;
  orden: number;
  /** Clave del icono 3D de la librería del frontend (ej. «pepito»); null = foto del primer plato. */
  icono: string | null;
}

export type MonedaPrecio = 'usd' | 'bs';

export interface Plato {
  id: string;
  nombre: string;
  categoriaId: string;
  /** Monto del precio EN SU MONEDA (moneda): Bs 1.000 fijo o $1 fijo (Elis 2026-12-14). */
  precio: number;
  moneda: MonedaPrecio;
  /** Alias de compatibilidad = precio (monto en su moneda). */
  precioUsd: number;
  fotoUrl: string;
  disponible: boolean;
  /** Interruptor «Mostrar en TV». */
  enTv: boolean;
  orden: number;
  creadoEl: Date;
}

export type NuevaCategoria = Omit<Categoria, 'id'>;
export type NuevoPlato = Omit<Plato, 'id' | 'creadoEl' | 'precio'>;

export interface FiltroPlatos {
  categoriaId?: string;
  disponible?: boolean;
  enTv?: boolean;
}

/** Foto subida del plato: bytes ya reducidos por el frontend (máx. 900 px). */
export interface FotoPlato {
  tipo: 'image/jpeg' | 'image/png' | 'image/webp';
  datos: Buffer;
}
