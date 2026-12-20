import { usdABs } from '../../../shared/domain/money';

export type Moneda = 'usd' | 'bs';

export interface CalculoPago {
  /** Lo RECIBIDO en esta parte (puede superar el total: el excedente es vuelto). */
  montoUsd: number;
  /** Solo en métodos en Bs: round(monto_usd * tasa, 2), congelado al cobrar. */
  montoBs: number | null;
  /** La tasa de ESE cobro (§7.2): nunca se recalcula. */
  tasaBcv: number;
  /** Excedente devuelto al cliente; solo la última parte del cobro lo lleva. */
  vueltoUsd: number;
  /** Equivalente del vuelto en Bs con la tasa del cobro; null sin vuelto. */
  vueltoBs: number | null;
}

export function calcularPago(
  recibidoUsd: number,
  moneda: Moneda,
  tasaBcv: number,
  vueltoUsd = 0,
  montoBsReal?: number | null,
): CalculoPago {
  /* Si el cliente pagó en Bs, se guarda el monto Bs REAL recibido (tal cual
     lo envió el frontend), no el reconstruido desde el $ redondeado a
     centavos: Bs 5.000 a tasa 939 se registra Bs 5.000, no Bs 4.995,48. */
  const montoBs =
    moneda === 'bs' ? (montoBsReal ?? usdABs(recibidoUsd, tasaBcv)) : null;
  let vueltoBs: number | null = null;
  if (vueltoUsd > 0) {
    vueltoBs =
      moneda === 'bs' && montoBsReal != null
        ? /* Vuelto real en Bs: lo recibido menos lo que esa parte debía en
             Bs; nunca negativo ni mayor que lo recibido en la parte. */
          Math.min(
            montoBsReal,
            Math.max(
              0,
              Math.round(
                (montoBsReal - usdABs(recibidoUsd - vueltoUsd, tasaBcv)) * 100,
              ) / 100,
            ),
          )
        : usdABs(vueltoUsd, tasaBcv);
    if (moneda === 'bs' && montoBs !== null)
      vueltoBs = Math.min(vueltoBs, montoBs);
  }
  return {
    montoUsd: recibidoUsd,
    montoBs,
    tasaBcv,
    vueltoUsd,
    vueltoBs,
  };
}

export interface PagoVista {
  id: string;
  /** Correlativo global del cobro (histórico). */
  numero: number;
  pedidoId: string;
  numeroDia: number;
  metodo: { id: string; nombre: string; moneda: Moneda };
  montoUsd: number;
  montoBs: number | null;
  tasaBcv: number;
  vueltoUsd: number;
  vueltoBs: number | null;
  cobradoPor: { id: string; nombre: string };
  creadoEl: Date;
}

/** Fila del histórico de ventas: el pedido completo, con su detalle. */
export interface VentaHistorial {
  id: string;
  jornadaNumero: number;
  numeroDia: number;
  estado: string;
  referencia: string;
  totalUsd: number;
  /** Total en Bs y tasa guardados en el pedido al vender (histórico). */
  totalBs: number | null;
  tasaBcv: number | null;
  creadoEl: string;
  cobradoEl: string | null;
  anuladoEl: string | null;
  motivoAnulacion: string | null;
  tomadoPor: { id: string; nombre: string };
  anuladoPor: { id: string; nombre: string } | null;
  items: {
    nombrePlato: string;
    moneda: Moneda;
    precio: number;
    precioUsd: number;
    precioBs: number | null;
    cantidad: number;
  }[];
  pagos: {
    numero: number;
    metodo: string;
    montoUsd: number;
    montoBs: number | null;
    tasaBcv: number | null;
    vueltoUsd: number;
    vueltoBs: number | null;
    cobradoPor: string;
    creadoEl: string;
  }[];
}
