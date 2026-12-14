import { Injectable } from '@nestjs/common';
import {
  ConflictError,
  InvalidInputError,
  NotFoundError,
} from '../../../shared/domain/errors';
import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import { calcularPago, type PagoVista } from '../domain/pago';
import { PagosRepository, type MetodoCobro } from './pagos.repository';

/** Una parte del cobro. Sin montoUsd = el total completo (cobro simple). */
export interface ParteCobro {
  metodoId: string;
  montoUsd?: number;
}

@Injectable()
export class PagosService {
  constructor(private readonly repo: PagosRepository) {}

  /**
   * Cobro simple (una parte; sin monto = total exacto, compatibilidad) o
   * mixto (varias partes). Regla de Elis: si lo recibido no alcanza el
   * total se rechaza (no se cobra incompleto); si lo supera, el excedente
   * es el vuelto y queda registrado en la ÚLTIMA parte (la que completó el
   * cobro). Solo desde «cobrar» (cocina → cobrar → pagado). Cada pago
   * guarda lo recibido, la tasa vigente de ese instante y su monto en Bs,
   * congelados; el cierre suma el neto (recibido - vuelto) por método.
   */
  async cobrar(
    pedidoId: string,
    partes: ParteCobro[],
    usuarioId: string,
  ): Promise<PagoVista[]> {
    if (partes.length === 0)
      throw new InvalidInputError('El cobro necesita al menos un método');
    const metodos = new Map<string, MetodoCobro>();
    for (const parte of partes) {
      if (metodos.has(parte.metodoId)) continue;
      const metodo = await this.repo.metodo(parte.metodoId);
      if (!metodo) throw new NotFoundError('Método de pago no encontrado');
      if (!metodo.activo)
        throw new ConflictError(`El método «${metodo.nombre}» está desactivado`);
      metodos.set(parte.metodoId, metodo);
    }

    const pagoIds = await this.repo.transaccionCobro(async (tx) => {
      const pedido = await tx.marcarPagado(pedidoId);
      if (!pedido) {
        const estado = await tx.estadoDe(pedidoId);
        if (!estado) throw new NotFoundError('Pedido no encontrado');
        throw new ConflictError(
          `Solo se cobra un pedido en «cobrar»; este está en «${estado}»`,
          { estado },
        );
      }
      const totalCent = Math.round(pedido.totalUsd * 100);
      const montos = partes.map((p) =>
        p.montoUsd === undefined ? totalCent : Math.round(p.montoUsd * 100),
      );
      if (montos.some((m) => m <= 0))
        throw new InvalidInputError('Cada parte del pago mixto debe ser mayor que cero');
      const suma = montos.reduce((a, b) => a + b, 0);
      if (suma < totalCent)
        throw new InvalidInputError(
          `Faltan $${((totalCent - suma) / 100).toFixed(2)} para completar el total de $${pedido.totalUsd.toFixed(2)}; no se puede cobrar incompleto`,
        );
      const excedenteCent = suma - totalCent;
      const tasa = await tx.tasaVigente();
      const ids: string[] = [];
      for (const [i, parte] of partes.entries()) {
        const vueltoUsd = i === partes.length - 1 ? excedenteCent / 100 : 0;
        ids.push(
          await tx.insertarPago({
            pedidoId,
            metodoId: parte.metodoId,
            cobradoPorId: usuarioId,
            ...calcularPago(
              montos[i] / 100,
              metodos.get(parte.metodoId)!.moneda,
              tasa,
              vueltoUsd,
            ),
          }),
        );
      }
      return ids;
    });
    const vistas = await Promise.all(pagoIds.map((id) => this.repo.obtener(id)));
    return vistas.filter((v): v is PagoVista => v !== null);
  }

  listarPorJornada(
    page: PageRequest,
    jornadaId?: string,
  ): Promise<Paginated<PagoVista>> {
    return this.repo.listarPorJornada(page, jornadaId);
  }

  historialVentas(desde: string, hasta: string) {
    return this.repo.historialVentas(desde, hasta);
  }
}
