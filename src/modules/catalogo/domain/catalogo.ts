export interface Categoria {
  id: string;
  nombre: string;
  orden: number;
}

export interface Plato {
  id: string;
  nombre: string;
  categoriaId: string;
  precioUsd: number;
  fotoUrl: string;
  disponible: boolean;
  /** Interruptor «Mostrar en TV». */
  enTv: boolean;
  orden: number;
  creadoEl: Date;
}

export type NuevaCategoria = Omit<Categoria, 'id'>;
export type NuevoPlato = Omit<Plato, 'id' | 'creadoEl'>;

export interface FiltroPlatos {
  categoriaId?: string;
  disponible?: boolean;
  enTv?: boolean;
}
