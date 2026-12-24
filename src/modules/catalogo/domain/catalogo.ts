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
  /** Interruptor manual; el stock 0 agota aparte (ver agotadoPorStock). */
  disponible: boolean;
  /** Interruptor «Mostrar en TV». */
  enTv: boolean;
  orden: number;
  /**
   * Stock opcional: null = sin control (se vende siempre); un entero >= 0
   * activa el control y cada venta descuenta (0 = agotado).
   */
  stockCantidad: number | null;
  /** true solo con control activo y stock en 0. */
  agotadoPorStock: boolean;
  creadoEl: Date;
}

export type NuevaCategoria = Omit<Categoria, 'id'>;
export type NuevoPlato = Omit<
  Plato,
  'id' | 'creadoEl' | 'precio' | 'agotadoPorStock'
>;

/** Una línea del historial de stock de un plato (tabla stock_movimientos). */
export interface MovimientoStock {
  id: string;
  platoId: string;
  /** + entra, − sale (venta negativa, anulación positiva…). */
  delta: number;
  /** Stock que quedó tras el movimiento. */
  saldoResultante: number;
  /** «venta», «anulacion», «edicion», «inicial» o el texto del ajuste manual. */
  motivo: string;
  pedidoId: string | null;
  usuarioId: string | null;
  usuarioNombre: string | null;
  creadoEl: Date;
}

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
