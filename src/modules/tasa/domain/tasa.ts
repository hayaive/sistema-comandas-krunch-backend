export interface TasaVista {
  id: string;
  tasa: number;
  /** null = la creó la semilla. */
  cambiadoPor: { id: string; nombre: string } | null;
  creadoEl: Date;
}

export interface TasaHistorialVista extends TasaVista {
  tasaAnterior: number | null;
}

/** Misma tasa a 4 decimales (numeric(14,4)): si llega igual a la vigente no se registra nada. */
export const esMismaTasa = (a: number, b: number): boolean =>
  Math.round(a * 10_000) === Math.round(b * 10_000);
