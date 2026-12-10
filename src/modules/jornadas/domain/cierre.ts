import { ConflictError } from '../../../shared/domain/errors';
import { aCentavos, deCentavos } from '../../../shared/domain/money';

export type Moneda = 'usd' | 'bs';

/** Un pago de un pedido «pagado» de la jornada que se cierra. */
export interface PagoCobrado {
  metodo: string;
  moneda: Moneda;
  montoUsd: number;
  montoBs: number | null;
}

/** Snapshot congelado en `jornadas.desglose_metodos` (nombre del método tal como era ese día). */
export interface DesgloseMetodo {
  metodo: string;
  moneda: Moneda;
  cantidad: number;
  montoUsd: number;
  montoBs: number;
}

export interface ResumenCierre {
  totalUsd: number;
  numPedidos: number;
  desglose: DesgloseMetodo[];
}

export interface CierreVista extends ResumenCierre {
  id: string;
  numero: number;
  abiertaEl: Date;
  cerradaEl: Date;
  /** Fecha local del cierre (zona horaria del negocio). */
  fecha: string;
  cerradaPor: { id: string; nombre: string };
  ticketPromedio: number;
}

/** Decisión: se rechaza el cierre mientras queden pedidos en «cocina» o «cobrar». */
export function asegurarSinPendientes(pendientes: number): void {
  if (pendientes > 0) {
    throw new ConflictError(
      `No se puede cerrar la jornada: hay ${pendientes} pedido(s) en cocina o por cobrar`,
      { pendientes },
    );
  }
}

/** Totales del cierre en centavos, agrupados por (método, moneda). Solo entran pedidos «pagado». */
export function calcularCierre(pagos: PagoCobrado[]): ResumenCierre {
  const grupos = new Map<
    string,
    {
      metodo: string;
      moneda: Moneda;
      cantidad: number;
      usd: number;
      bs: number;
    }
  >();
  let totalCentavos = 0;
  for (const p of pagos) {
    const clave = `${p.metodo}\u0000${p.moneda}`;
    const g = grupos.get(clave) ?? {
      metodo: p.metodo,
      moneda: p.moneda,
      cantidad: 0,
      usd: 0,
      bs: 0,
    };
    g.cantidad += 1;
    g.usd += aCentavos(p.montoUsd);
    g.bs += aCentavos(p.montoBs ?? 0);
    grupos.set(clave, g);
    totalCentavos += aCentavos(p.montoUsd);
  }
  const desglose = [...grupos.values()]
    .sort((a, b) => b.usd - a.usd || a.metodo.localeCompare(b.metodo))
    .map((g) => ({
      metodo: g.metodo,
      moneda: g.moneda,
      cantidad: g.cantidad,
      montoUsd: deCentavos(g.usd),
      montoBs: deCentavos(g.bs),
    }));
  return {
    totalUsd: deCentavos(totalCentavos),
    numPedidos: pagos.length,
    desglose,
  };
}

export const ticketPromedio = (totalUsd: number, numPedidos: number): number =>
  numPedidos ? Math.round((totalUsd / numPedidos) * 100) / 100 : 0;
