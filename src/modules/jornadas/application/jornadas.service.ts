import { Injectable } from '@nestjs/common';
import { ConflictError, NotFoundError } from '../../../shared/domain/errors';
import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import {
  asegurarSinPendientes,
  calcularCierre,
  type CierreVista,
} from '../domain/cierre';
import { type JornadaActual, JornadasRepository } from './jornadas.repository';

/**
 * Ventana de idempotencia del cierre: si la jornada abierta no tiene
 * ningún pedido y el último cierre fue hace menos de esto, la petición se
 * trata como REINTENTO del cierre anterior (doble toque, corte de red) y
 * se devuelve ese cierre en vez de cerrar la jornada nueva vacía.
 */
export const VENTANA_REINTENTO_CIERRE_MS = 10 * 60_000;

@Injectable()
export class JornadasService {
  constructor(private readonly repo: JornadasRepository) {}

  async actual(): Promise<JornadaActual> {
    const jornada = await this.repo.actual();
    if (!jornada) throw new NotFoundError('No hay una jornada abierta');
    return jornada;
  }

  /**
   * Cierra la jornada abierta y abre la siguiente (data-model.md):
   * bloquear → rechazar si hay pendientes → totales de los «pagado» → cerrar → abrir n + 1.
   * El día cerrado ya no se edita (triggers en la base).
   */
  async cerrar(usuarioId: string): Promise<CierreVista> {
    const jornadaId = await this.repo.transaccionCierre(async (tx) => {
      const jornada = await tx.bloquearJornadaAbierta();
      if (!jornada) throw new ConflictError('No hay una jornada abierta');
      if ((await tx.contarPedidos(jornada.id)) === 0) {
        const ultimo = await tx.ultimoCierre();
        if (
          ultimo &&
          Date.now() - new Date(ultimo.cerradaEl).getTime() <=
            VENTANA_REINTENTO_CIERRE_MS
        )
          return ultimo.id;
      }
      asegurarSinPendientes(await tx.contarPendientes(jornada.id));
      const resumen = calcularCierre(await tx.pagosCobrados(jornada.id));
      await tx.cerrar(jornada.id, usuarioId, resumen);
      await tx.abrir(jornada.numero + 1);
      return jornada.id;
    });
    return (await this.repo.obtenerCierre(jornadaId))!;
  }

  async obtenerCierre(id: string): Promise<CierreVista> {
    const cierre = await this.repo.obtenerCierre(id);
    if (!cierre) throw new NotFoundError('Cierre no encontrado');
    return cierre;
  }

  cierres(page: PageRequest): Promise<Paginated<CierreVista>> {
    return this.repo.cierres(page);
  }
}
