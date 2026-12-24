import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import type { Permiso } from '../../../shared/domain/permiso';
import type {
  EstadoPedido,
  ItemActual,
  PedidoEditado,
  PedidoNuevo,
  PedidoVista,
  PlatoVendible,
} from '../domain/pedido';

export interface FiltroPedidos {
  estados?: EstadoPedido[];
  /** Sin valor = jornada actual. */
  jornadaId?: string;
}

export abstract class PedidosRepository {
  abstract platosPorIds(ids: string[]): Promise<PlatoVendible[]>;
  /** Tasa BCV vigente para convertir precios en Bs; null si no hay registro. */
  abstract tasaVigente(): Promise<number | null>;
  /**
   * Asigna el correlativo atómico de la jornada abierta e inserta pedido + items
   * en una transacción. null = no hay jornada abierta.
   */
  abstract crear(
    pedido: PedidoNuevo,
    tomadoPorId: string,
    claveIdempotencia?: string,
    huellaIdempotencia?: string,
  ): Promise<string | null>;
  /**
   * Pedido ya creado con esa clave por ese usuario, con la huella de su
   * payload (null en filas anteriores a la huella), si existe.
   */
  abstract porClaveIdempotencia(
    tomadoPorId: string,
    clave: string,
  ): Promise<{ id: string; huella: string | null } | null>;
  /** Permisos vigentes del usuario (para anular pagados / editar ajenos). */
  abstract permisosDe(usuarioId: string): Promise<Permiso[]>;
  abstract obtener(id: string): Promise<PedidoVista | null>;
  abstract listar(
    page: PageRequest,
    filtro: FiltroPedidos,
  ): Promise<Paginated<PedidoVista>>;
  /** Tablero de cocina / por cobrar: pedidos vivos en orden de llegada. */
  abstract activos(page: PageRequest): Promise<Paginated<PedidoVista>>;
  /** cocina → cobrar. false si el pedido no estaba en «cocina». */
  abstract marcarListo(id: string): Promise<boolean>;
  /**
   * false si no existe, ya estaba anulado o (sin permitirPagado) está
   * pagado. La guarda va en el UPDATE: no hay ventana entre revisar el
   * estado y anular.
   */
  abstract anular(
    id: string,
    usuarioId: string,
    motivo: string,
    permitirPagado: boolean,
  ): Promise<boolean>;
  /**
   * En una transacción: bloquea el pedido (FOR UPDATE, choca con el cobro y la
   * anulación), le pasa estado e items a `editar` y guarda el resultado, con
   * editado_el = now() y su autor. false si el pedido no existe.
   */
  abstract editar(
    id: string,
    usuarioId: string,
    editar: (
      estado: EstadoPedido,
      items: ItemActual[],
      tasaOriginal: number | null,
      tomadoPorId: string,
    ) => PedidoEditado,
  ): Promise<boolean>;
  abstract estadoDe(id: string): Promise<EstadoPedido | null>;
}
