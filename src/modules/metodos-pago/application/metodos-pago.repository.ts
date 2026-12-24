import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import type { MetodoPago } from '../domain/metodo-pago';

export type NuevoMetodoPago = Omit<MetodoPago, 'id'>;
export type CambiosMetodoPago = Partial<
  Pick<MetodoPago, 'nombre' | 'activo' | 'orden'>
>;

export abstract class MetodosPagoRepository {
  abstract listar(
    page: PageRequest,
    filtro: { activo?: boolean },
  ): Promise<Paginated<MetodoPago>>;
  abstract crear(datos: NuevoMetodoPago): Promise<MetodoPago>;
  abstract obtener(id: string): Promise<MetodoPago | null>;
  abstract actualizar(
    id: string,
    cambios: CambiosMetodoPago,
  ): Promise<MetodoPago | null>;
  /** Cobros históricos que usan el método: con cobros no se puede eliminar. */
  abstract contarPagos(id: string): Promise<number>;
  abstract eliminar(id: string): Promise<boolean>;
}
