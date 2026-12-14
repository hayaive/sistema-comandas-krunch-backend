/** semilla = la cargó seed.sql · manual = POST /tasa · bcv = sincronización con el BCV. */
export type OrigenTasa = 'semilla' | 'manual' | 'bcv';

export interface TasaVista {
  id: string;
  /** Correlativo global del registro de tasa (histórico). */
  numero: number;
  tasa: number;
  origen: OrigenTasa;
  /** Solo en origen «manual». */
  cambiadoPor: { id: string; nombre: string } | null;
  creadoEl: Date;
}

export interface TasaHistorialVista extends TasaVista {
  tasaAnterior: number | null;
}

/** Misma tasa a 4 decimales (numeric(14,4)): si llega igual a la vigente no se registra nada. */
export const esMismaTasa = (a: number, b: number): boolean =>
  Math.round(a * 10_000) === Math.round(b * 10_000);
