import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import type {
  CalculoPago,
  Moneda,
  PagoVista,
  VentaHistorial,
} from '../domain/pago';

export interface MetodoCobro {
  id: string;
  nombre: string;
  moneda: Moneda;
  activo: boolean;
}

/** Pasos del cobro, en una transacción y en el orden de data-model.md. */
export interface CobroTx {
  /** UPDATE con guarda `estado = 'cobrar'`. null si no se pudo (0 filas). */
  marcarPagado(pedidoId: string): Promise<{ totalUsd: number } | null>;
  estadoDe(pedidoId: string): Promise<string | null>;
  tasaVigente(): Promise<number>;
  insertarPago(
    pago: CalculoPago & {
      pedidoId: string;
      metodoId: string;
      cobradoPorId: string;
    },
  ): Promise<string>;
}

export abstract class PagosRepository {
  abstract metodo(id: string): Promise<MetodoCobro | null>;
  abstract transaccionCobro<T>(fn: (tx: CobroTx) => Promise<T>): Promise<T>;
  abstract obtener(id: string): Promise<PagoVista | null>;
  /** Cobros de pedidos «pagado» de una jornada (sin valor = la actual). */
  abstract listarPorJornada(
    page: PageRequest,
    jornadaId?: string,
  ): Promise<Paginated<PagoVista>>;
  /**
   * Histórico de ventas por rango de fechas (pedidos completos), con tope
   * de 1.000 filas: metadata.total trae el total real y metadata.truncado
   * avisa si el rango tiene más pedidos de los devueltos.
   */
  abstract historialVentas(
    desde: string,
    hasta: string,
  ): Promise<Paginated<VentaHistorial>>;
}
