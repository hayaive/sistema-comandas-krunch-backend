import { Injectable } from '@nestjs/common';
import { ConflictError, NotFoundError } from '../../../shared/domain/errors';
import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import { calcularPago, type PagoVista } from '../domain/pago';
import { PagosRepository } from './pagos.repository';

@Injectable()
export class PagosService {
  constructor(private readonly repo: PagosRepository) {}

  /**
   * Un solo método por pedido (§15.3) y solo desde «cobrar» (flujo cocina → cobrar → pagado).
   * El pago guarda la tasa vigente de ese instante y su monto en Bs, congelados.
   */
  async cobrar(
    pedidoId: string,
    metodoId: string,
    usuarioId: string,
  ): Promise<PagoVista> {
    const metodo = await this.repo.metodo(metodoId);
    if (!metodo) throw new NotFoundError('Método de pago no encontrado');
    if (!metodo.activo)
      throw new ConflictError(`El método «${metodo.nombre}» está desactivado`);

    const pagoId = await this.repo.transaccionCobro(async (tx) => {
      const pedido = await tx.marcarPagado(pedidoId);
      if (!pedido) {
        const estado = await tx.estadoDe(pedidoId);
        if (!estado) throw new NotFoundError('Pedido no encontrado');
        throw new ConflictError(
          `Solo se cobra un pedido en «cobrar»; este está en «${estado}»`,
          { estado },
        );
      }
      const tasa = await tx.tasaVigente();
      return tx.insertarPago({
        pedidoId,
        metodoId,
        cobradoPorId: usuarioId,
        ...calcularPago(pedido.totalUsd, metodo.moneda, tasa),
      });
    });
    return (await this.repo.obtener(pagoId))!;
  }

  listarPorJornada(
    page: PageRequest,
    jornadaId?: string,
  ): Promise<Paginated<PagoVista>> {
    return this.repo.listarPorJornada(page, jornadaId);
  }
}
