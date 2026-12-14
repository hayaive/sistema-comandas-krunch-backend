import { usdABs } from '../../../shared/domain/money';

export type Moneda = 'usd' | 'bs';

export interface CalculoPago {
  montoUsd: number;
  /** Solo en métodos en Bs: round(monto_usd * tasa, 2), congelado al cobrar. */
  montoBs: number | null;
  /** La tasa de ESE cobro (§7.2): nunca se recalcula. */
  tasaBcv: number;
}

export function calcularPago(
  totalUsd: number,
  moneda: Moneda,
  tasaBcv: number,
): CalculoPago {
  return {
    montoUsd: totalUsd,
    montoBs: moneda === 'bs' ? usdABs(totalUsd, tasaBcv) : null,
    tasaBcv,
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
  cobradoPor: { id: string; nombre: string };
  creadoEl: Date;
}
