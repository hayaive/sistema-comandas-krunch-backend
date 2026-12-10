import { InvalidInputError } from '../../../shared/domain/errors';

export const MONEDAS = ['usd', 'bs'] as const;
export type Moneda = (typeof MONEDAS)[number];

export interface MetodoPago {
  id: string;
  clave: string;
  nombre: string;
  /** Define si el cobro guarda el monto en Bs. No cambia después de creado. */
  moneda: Moneda;
  activo: boolean;
  orden: number;
}

/** «Pago móvil» → «pago_movil» (CHECK `clave ~ '^[a-z_]+$'`). */
export function claveDesdeNombre(nombre: string): string {
  const clave = nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!clave)
    throw new InvalidInputError('El nombre del método debe contener letras');
  return clave;
}
