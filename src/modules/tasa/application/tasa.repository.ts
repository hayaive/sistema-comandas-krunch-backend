import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import type { TasaHistorialVista, TasaVista } from '../domain/tasa';

export abstract class TasaRepository {
  /** La vigente es la fila más reciente del historial inmutable. */
  abstract vigente(): Promise<TasaVista | null>;
  abstract registrar(tasa: number, usuarioId: string): Promise<TasaVista>;
  abstract historial(page: PageRequest): Promise<Paginated<TasaHistorialVista>>;
}
