import { ConflictError } from '../../../shared/domain/errors';
import { aCentavos, deCentavos } from '../../../shared/domain/money';

export type Moneda = 'usd' | 'bs';

/** Un pago de un pedido «pagado» de la jornada que se cierra. */
export interface PagoCobrado {
  /** Pedido al que pertenece esta parte: un cobro mixto tiene varias partes
   * del MISMO pedido y cuenta una sola vez en numPedidos/ticket promedio. */
  pedidoId: string;
  metodo: string;
  moneda: Moneda;
  /** Lo recibido en esta parte. */
  montoUsd: number;
  montoBs: number | null;
  /** Excedente devuelto al cliente (solo en la última parte del cobro). */
  vueltoUsd: number;
  vueltoBs: number | null;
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

/** Totales del cierre en centavos, agrupados por (método, moneda). Solo entran
 * pedidos «pagado». El ingreso es el NETO (recibido - vuelto): el vuelto no es
 * venta. En Bs el vuelto solo resta en métodos en Bs (como montoBs, que en
 * métodos $ es null y el desglose muestra 0). */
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
  const pedidos = new Set<string>();
  for (const p of pagos) {
    pedidos.add(p.pedidoId);
    const clave = `${p.metodo}\u0000${p.moneda}`;
    const g = grupos.get(clave) ?? {
      metodo: p.metodo,
      moneda: p.moneda,
      cantidad: 0,
      usd: 0,
      bs: 0,
    };
    g.cantidad += 1;
    const netoUsd = aCentavos(p.montoUsd) - aCentavos(p.vueltoUsd);
    g.usd += netoUsd;
    g.bs +=
      aCentavos(p.montoBs ?? 0) -
      (p.moneda === 'bs' ? aCentavos(p.vueltoBs ?? 0) : 0);
    grupos.set(clave, g);
    totalCentavos += netoUsd;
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
    numPedidos: pedidos.size,
    desglose,
  };
}

export const ticketPromedio = (totalUsd: number, numPedidos: number): number =>
  numPedidos ? Math.round((totalUsd / numPedidos) * 100) / 100 : 0;
