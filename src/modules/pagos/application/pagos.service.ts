import { Injectable } from '@nestjs/common';
import {
  ConflictError,
  InvalidInputError,
  NotFoundError,
} from '../../../shared/domain/errors';
import { bsAUsd } from '../../../shared/domain/money';
import { rangoNegocio } from '../../../shared/domain/zona-horaria';
import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import { calcularPago, type PagoVista } from '../domain/pago';
import { PagosRepository, type MetodoCobro } from './pagos.repository';

/**
 * Una parte del cobro. Sin montoUsd ni montoBs = el total completo (cobro
 * simple, compatibilidad con el frontend actual). Con montoBs (métodos en
 * Bs) se guarda el monto Bs REAL recibido, tal cual, sin reconstruirlo
 * desde el $ redondeado; si además viene montoUsd, ese manda para el total
 * y ambos deben ser coherentes con la tasa (tolerancia de un centavo).
 */
export interface ParteCobro {
  metodoId: string;
  montoUsd?: number;
  montoBs?: number;
}

/**
 * Reparte el excedente como vuelto empezando por la última parte, pero
 * NUNCA más que lo recibido en cada parte: si el vuelto supera la última
 * parte (p. ej. $20 en efectivo + $1 por pago móvil para un total de $11),
 * el resto se asigna a las partes anteriores. Así ningún método queda con
 * neto negativo en el desglose del cierre.
 */
export function repartirVuelto(
  montosCent: number[],
  excedenteCent: number,
): number[] {
  const vueltos = montosCent.map(() => 0);
  let resto = excedenteCent;
  for (let i = montosCent.length - 1; i >= 0 && resto > 0; i--) {
    vueltos[i] = Math.min(montosCent[i], resto);
    resto -= vueltos[i];
  }
  return vueltos;
}

@Injectable()
export class PagosService {
  constructor(private readonly repo: PagosRepository) {}

  /**
   * Cobro simple (una parte; sin monto = total exacto, compatibilidad) o
   * mixto (varias partes). Regla de Elis: si lo recibido no alcanza el
   * total se rechaza (no se cobra incompleto); si lo supera, el excedente
   * es el vuelto. El vuelto se asigna desde la última parte hacia atrás,
   * sin superar lo recibido en ninguna parte (ningún método queda
   * negativo). Solo desde «cobrar» (cocina → cobrar → pagado). Cada pago
   * guarda lo recibido (en Bs, el monto real si vino montoBs), la tasa
   * vigente de ese instante y su monto en Bs, congelados; el cierre suma
   * el neto (recibido - vuelto) por método.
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
        throw new ConflictError(
          `El método «${metodo.nombre}» está desactivado`,
        );
      metodos.set(parte.metodoId, metodo);
    }
    if (
      partes.length > 1 &&
      partes.some((p) => p.montoUsd === undefined && p.montoBs === undefined)
    )
      throw new InvalidInputError(
        'En el pago mixto cada parte necesita montoUsd o montoBs',
      );
    for (const parte of partes) {
      if (
        parte.montoBs !== undefined &&
        metodos.get(parte.metodoId)!.moneda !== 'bs'
      )
        throw new InvalidInputError(
          'montoBs solo aplica a métodos de pago en bolívares',
        );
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
      const tasa = await tx.tasaVigente();
      const totalCent = Math.round(pedido.totalUsd * 100);
      const montos = partes.map((p) => {
        if (p.montoUsd !== undefined) return Math.round(p.montoUsd * 100);
        if (p.montoBs !== undefined)
          return Math.round(bsAUsd(p.montoBs, tasa) * 100);
        return totalCent;
      });
      /* Total $0 (plato de cortesía): el cobro sin monto es una parte en
         $0 y debe poder cerrarse; si no, el pedido queda en «cobrar» para
         siempre y bloquea el cierre de jornada. Con total > 0 cada parte
         sigue exigiendo monto positivo. */
      if (montos.some((m) => m < 0 || (m === 0 && totalCent > 0)))
        throw new InvalidInputError(
          'Cada parte del pago mixto debe ser mayor que cero',
        );
      /* montoBs real y montoUsd deben contar la misma historia: el $
         redondeado a centavos puede diferir del Bs real en hasta medio
         centavo convertido; se tolera un centavo. Fuera de eso es un
         dato incoherente que distorsionaría la caja en Bs. */
      for (const [i, parte] of partes.entries()) {
        if (parte.montoBs === undefined || parte.montoUsd === undefined)
          continue;
        const esperadoBs = (montos[i] / 100) * tasa;
        if (Math.abs(parte.montoBs - esperadoBs) > tasa * 0.01 + 0.01)
          throw new InvalidInputError(
            `El monto en Bs (${parte.montoBs}) no corresponde al monto en $ (${parte.montoUsd}) con la tasa ${tasa}`,
          );
      }
      const suma = montos.reduce((a, b) => a + b, 0);
      if (suma < totalCent)
        throw new InvalidInputError(
          `Faltan $${((totalCent - suma) / 100).toFixed(2)} para completar el total de $${pedido.totalUsd.toFixed(2)}; no se puede cobrar incompleto`,
        );
      const vueltos = repartirVuelto(montos, suma - totalCent);
      const ids: string[] = [];
      for (const [i, parte] of partes.entries()) {
        ids.push(
          await tx.insertarPago({
            pedidoId,
            metodoId: parte.metodoId,
            cobradoPorId: usuarioId,
            ...calcularPago(
              montos[i] / 100,
              metodos.get(parte.metodoId)!.moneda,
              tasa,
              vueltos[i] / 100,
              parte.montoBs ?? null,
            ),
          }),
        );
      }
      return ids;
    });
    const vistas = await Promise.all(
      pagoIds.map((id) => this.repo.obtener(id)),
    );
    return vistas.filter((v): v is PagoVista => v !== null);
  }

  listarPorJornada(
    page: PageRequest,
    jornadaId?: string,
  ): Promise<Paginated<PagoVista>> {
    return this.repo.listarPorJornada(page, jornadaId);
  }

  /**
   * Histórico por rango en hora del negocio (America/Caracas): una fecha
   * sola (YYYY-MM-DD) es el día completo en Caracas, no en UTC ni en la
   * zona del servidor; con desfase explícito se respeta el instante.
   */
  historialVentas(desde: string, hasta: string) {
    const rango = rangoNegocio(desde, hasta);
    return this.repo.historialVentas(rango.desde, rango.hasta);
  }
}
