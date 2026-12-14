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
): CalculoPago {
  return {
    montoUsd: recibidoUsd,
    montoBs: moneda === 'bs' ? usdABs(recibidoUsd, tasaBcv) : null,
    tasaBcv,
    vueltoUsd,
    vueltoBs: vueltoUsd > 0 ? usdABs(vueltoUsd, tasaBcv) : null,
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
