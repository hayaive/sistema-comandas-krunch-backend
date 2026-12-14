import { Injectable } from '@nestjs/common';
import {
  ConflictError,
  InvalidInputError,
  NotFoundError,
} from '../../../shared/domain/errors';
import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import {
  armarPedido,
  editarPedido,
  type LineaEdicion,
  type LineaPedido,
  type PedidoVista,
} from '../domain/pedido';
import { type FiltroPedidos, PedidosRepository } from './pedidos.repository';

@Injectable()
export class PedidosService {
  constructor(private readonly repo: PedidosRepository) {}

  /** Enviar = imprimir (§5.3): el pedido nace en «cocina» con el correlativo del día. */
  async crear(
    lineas: LineaPedido[],
    referencia: string,
    notaGeneral: string,
    usuarioId: string,
  ): Promise<PedidoVista> {
    const platos = await this.repo.platosPorIds([
      ...new Set(lineas.map((l) => l.platoId)),
    ]);
    const tasa = await this.repo.tasaVigente();
    const pedido = armarPedido(lineas, platos, referencia, notaGeneral, tasa);
    const id = await this.repo.crear(pedido, usuarioId);
    if (!id) throw new ConflictError('No hay una jornada abierta');
    return this.obtener(id);
  }

  /** Editar líneas, referencia y nota de un pedido en «cocina» o «cobrar». */
  async editar(
    id: string,
    lineas: LineaEdicion[],
    referencia: string,
    notaGeneral: string,
    usuarioId: string,
  ): Promise<PedidoVista> {
    const ids = [
      ...new Set(lineas.filter((l) => !l.itemId).map((l) => l.platoId)),
    ];
    const platos = ids.length ? await this.repo.platosPorIds(ids) : [];
    const tasa = await this.repo.tasaVigente();
    const existe = await this.repo.editar(
      id,
      usuarioId,
      (estado, items, tasaOriginal) =>
        editarPedido(
          estado,
          items,
          lineas,
          platos,
          referencia,
          notaGeneral,
          tasa,
          tasaOriginal,
        ),
    );
    if (!existe) throw new NotFoundError('Pedido no encontrado');
    return this.obtener(id);
  }

  async obtener(id: string): Promise<PedidoVista> {
    const pedido = await this.repo.obtener(id);
    if (!pedido) throw new NotFoundError('Pedido no encontrado');
    return pedido;
  }

  listar(
    page: PageRequest,
    filtro: FiltroPedidos,
  ): Promise<Paginated<PedidoVista>> {
    return this.repo.listar(page, filtro);
  }

  activos(page: PageRequest): Promise<Paginated<PedidoVista>> {
    return this.repo.activos(page);
  }

  async marcarListo(id: string): Promise<PedidoVista> {
    if (!(await this.repo.marcarListo(id)))
      throw await this.conflicto(id, 'marcar listo', '«cocina»');
    return this.obtener(id);
  }

  /** Anulación con motivo y autor (§15.2). Un pedido anulado no suma en el cierre. */
  async anular(
    id: string,
    motivo: string,
    usuarioId: string,
  ): Promise<PedidoVista> {
    const texto = motivo.trim();
    if (!texto)
      throw new InvalidInputError('El motivo de la anulación es obligatorio');
    if (!(await this.repo.anular(id, usuarioId, texto))) {
      throw await this.conflicto(
        id,
        'anular',
        'un estado distinto de «anulado»',
      );
    }
    return this.obtener(id);
  }

  /** La transición falló (0 filas): 404 si no existe, 409 con el estado actual si existe. */
  private async conflicto(
    id: string,
    accion: string,
    requiere: string,
  ): Promise<Error> {
    const estado = await this.repo.estadoDe(id);
    if (!estado) return new NotFoundError('Pedido no encontrado');
    return new ConflictError(
      `No se puede ${accion}: el pedido está en «${estado}» y se requiere ${requiere}`,
      {
        estado,
      },
    );
  }
}
