import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import type { OrigenTasa, TasaHistorialVista, TasaVista } from '../domain/tasa';

export abstract class TasaRepository {
  /** La vigente es la fila más reciente del historial inmutable. */
  abstract vigente(): Promise<TasaVista | null>;
  /** usuarioId solo en origen «manual» (CHECK en la base). */
  abstract registrar(
    tasa: number,
    origen: Exclude<OrigenTasa, 'semilla'>,
    usuarioId: string | null,
  ): Promise<TasaVista>;
  abstract historial(page: PageRequest): Promise<Paginated<TasaHistorialVista>>;
}

/** No se pudo leer la tasa de ninguna fuente (BCV ni respaldo). */
export class FuenteTasaError extends Error {}

/** Tasa oficial publicada (BCV, con respaldo). Lanza FuenteTasaError si todas fallan. */
export abstract class FuenteTasa {
  abstract obtener(): Promise<{ tasa: number; fuente: string }>;
}
