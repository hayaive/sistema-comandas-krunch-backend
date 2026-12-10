import { InvalidInputError } from '../../../shared/domain/errors';

export interface SesionVista {
  creadoEl: Date;
  ip: string | null;
  userAgent: string | null;
  ultimoUsoEl: Date;
  /** No revocada y con el refresh token vigente. */
  activa: boolean;
}

export interface SesionesPorDia {
  desde: string; // YYYY-MM-DD, hora local del negocio
  hasta: string;
  total: number;
  dias: { dia: string; sesiones: number }[];
}

export const MAX_DIAS_RANGO = 366;

/** Rango de fechas locales (YYYY-MM-DD), ambos extremos incluidos. */
export function validarRango(desde: string, hasta: string): void {
  if (desde > hasta)
    throw new InvalidInputError('«desde» no puede ser posterior a «hasta»');
  const dias = (Date.parse(hasta) - Date.parse(desde)) / 86_400_000 + 1;
  if (dias > MAX_DIAS_RANGO) {
    throw new InvalidInputError(
      `El rango no puede superar ${MAX_DIAS_RANGO} días`,
    );
  }
}
