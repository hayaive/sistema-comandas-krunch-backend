import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  ConflictError,
  ForbiddenError,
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

/**
 * Huella del payload de creación para la idempotencia: misma clave con
 * otra huella es otra venta (409), no un reintento. Ítems ordenados para
 * que reordenar el carrito no cambie la huella.
 */
export function huellaPedido(
  lineas: LineaPedido[],
  referencia: string,
  notaGeneral: string,
): string {
  const items = lineas
    .map((l) => ({
      platoId: l.platoId,
      cantidad: l.cantidad,
      nota: l.nota.trim(),
    }))
    .sort((a, b) =>
      `${a.platoId}|${a.nota}|${a.cantidad}`.localeCompare(
        `${b.platoId}|${b.nota}|${b.cantidad}`,
      ),
    );
  return createHash('sha256')
    .update(
      JSON.stringify({
        referencia: referencia.trim(),
        notaGeneral: notaGeneral.trim(),
        items,
      }),
    )
    .digest('hex');
}

const esCaja = (permisos: string[]): boolean =>
  permisos.some((x) => ['cobrar', 'cierre', 'usuarios'].includes(x));

@Injectable()
export class PedidosService {
  constructor(private readonly repo: PedidosRepository) {}

  /** Enviar = imprimir (§5.3): el pedido nace en «cocina» con el correlativo del día. */
  async crear(
    lineas: LineaPedido[],
    referencia: string,
    notaGeneral: string,
    usuarioId: string,
    claveIdempotencia?: string,
  ): Promise<PedidoVista> {
    /* Reintento con la misma clave Y la misma huella: el pedido original,
       sin revalidar el menú. Misma clave con otro payload es otra venta
       que se descartaría en silencio: 409 (auditoría 2026-12-24). Las
       filas legadas sin huella se aceptan como reintento. */
    const huella = claveIdempotencia
      ? huellaPedido(lineas, referencia, notaGeneral)
      : undefined;
    if (claveIdempotencia) {
      const previo = await this.repo.porClaveIdempotencia(
        usuarioId,
        claveIdempotencia,
      );
      if (previo) {
        if (previo.huella && previo.huella !== huella)
          throw new ConflictError(
            'La clave de idempotencia ya se usó para un pedido distinto',
            { pedidoId: previo.id },
          );
        return this.obtener(previo.id);
      }
    }
    const platos = await this.repo.platosPorIds([
      ...new Set(lineas.map((l) => l.platoId)),
    ]);
    const tasa = await this.repo.tasaVigente();
    const pedido = armarPedido(lineas, platos, referencia, notaGeneral, tasa);
    /* Con clave de idempotencia, un reintento devuelve el pedido original. */
    const id = await this.repo.crear(
      pedido,
      usuarioId,
      claveIdempotencia,
      huella,
    );
    if (!id) throw new ConflictError('No hay una jornada abierta');
    return this.obtener(id);
  }

  /** Editar líneas, referencia y nota de un pedido solo en «cocina» (en «cobrar» ya no: 409). */
  async editar(
    id: string,
    lineas: LineaEdicion[],
    referencia: string,
    notaGeneral: string,
    usuarioId: string,
  ): Promise<PedidoVista> {
    /* Todos los platos de las líneas, también los de items existentes:
       subir la cantidad exige que el plato siga vivo y disponible. */
    const ids = [...new Set(lineas.map((l) => l.platoId))];
    const platos = ids.length ? await this.repo.platosPorIds(ids) : [];
    const tasa = await this.repo.tasaVigente();
    const permisos = await this.repo.permisosDe(usuarioId);
    const existe = await this.repo.editar(
      id,
      usuarioId,
      (estado, items, tasaOriginal, tomadoPorId) => {
        /* Editar exige ser el autor CON permiso «pedidos», o caja
           (cobrar/cierre/usuarios). Cocina sin pedidos no edita, ni
           siquiera lo suyo si le quitaron el permiso. */
        const autorConPedidos =
          tomadoPorId === usuarioId && permisos.includes('pedidos');
        if (!autorConPedidos && !esCaja(permisos))
          throw new ForbiddenError(
            tomadoPorId === usuarioId
              ? 'Editar pedidos exige el permiso «pedidos» (o caja)'
              : 'Este pedido lo tomó otra persona: solo su autor o caja pueden editarlo',
          );
        return editarPedido(
          estado,
          items,
          lineas,
          platos,
          referencia,
          notaGeneral,
          tasa,
          tasaOriginal,
        );
      },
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

  /**
   * Anulación con motivo y autor (§15.2). Un pedido anulado no suma en el
   * cierre. Anular un pedido YA PAGADO (sale del cierre: hueco de control
   * interno) exige permiso fuerte «cierre» o «usuarios», no basta caja.
   */
  async anular(
    id: string,
    motivo: string,
    usuarioId: string,
  ): Promise<PedidoVista> {
    const texto = motivo.trim();
    if (!texto)
      throw new InvalidInputError('El motivo de la anulación es obligatorio');
    const permisos = await this.repo.permisosDe(usuarioId);
    const permitirPagado = permisos.some(
      (x) => x === 'cierre' || x === 'usuarios',
    );
    /* «cifras» no anula (ni pagado ni sin pagar): anular exige ser el
       autor con «pedidos» o caja; un pagado, además cierre/usuarios.
       La guarda atómica del UPDATE sigue mandando si el estado cambia
       entre esta lectura y la anulación. */
    const actual = await this.obtener(id);
    if (actual.estado === 'pagado' && !permitirPagado)
      throw new ForbiddenError(
        'Anular un pedido pagado exige el permiso de cierre o de usuarios',
      );
    const autorConPedidos =
      actual.tomadoPor.id === usuarioId && permisos.includes('pedidos');
    if (!autorConPedidos && !esCaja(permisos))
      throw new ForbiddenError(
        'Anular pedidos exige ser su autor con el permiso «pedidos», o caja',
      );
    if (!(await this.repo.anular(id, usuarioId, texto, permitirPagado))) {
      const estado = await this.repo.estadoDe(id);
      if (estado === 'pagado' && !permitirPagado)
        throw new ForbiddenError(
          'Anular un pedido pagado exige el permiso de cierre o de usuarios',
        );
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
