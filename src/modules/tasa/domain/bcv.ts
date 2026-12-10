/* Tasa oficial del BCV: parseo de la página y horario de actualización.
   Venezuela (America/Caracas) es UTC-4 fijo, sin horario de verano: los cortes
   de 00:00 y 12:00 de Caracas son siempre las 04:00 y 16:00 UTC. */

const HORA = 3_600_000;
const OFFSET_CARACAS = -4 * HORA;
const CADA = 12 * HORA;

/** «937,35390000» o «1.234,5» (formato venezolano) → número. NaN si no es un número. */
export function parsearNumeroVe(texto: string): number {
  const limpio = texto.trim().replace(/\./g, '').replace(',', '.');
  return /^\d+(\.\d+)?$/.test(limpio) ? Number(limpio) : NaN;
}

/** Valor de `<div id="dolar"> … <strong>937,35390000</strong>` en bcv.org.ve. NaN si no está. */
export function parsearTasaBcv(html: string): number {
  const m =
    /<div[^>]*\bid=["']dolar["'][^>]*>[\s\S]*?<strong[^>]*>([^<]+)<\/strong>/i.exec(
      html,
    );
  return m ? parsearNumeroVe(m[1]) : NaN;
}

/** Siguiente 00:00 o 12:00 de Caracas estrictamente posterior a `ahora`. */
export function proximoCorte(ahora: Date): Date {
  const local = ahora.getTime() + OFFSET_CARACAS;
  return new Date((Math.floor(local / CADA) + 1) * CADA - OFFSET_CARACAS);
}

/** Último 00:00 o 12:00 de Caracas que ya pasó (o es justo `ahora`). */
export const ultimoCorte = (ahora: Date): Date =>
  new Date(proximoCorte(ahora).getTime() - CADA);

/** La columna es numeric(14,4). */
export const redondearTasa = (tasa: number): number =>
  Math.round(tasa * 10_000) / 10_000;

export const VARIACION_MAXIMA = 0.5;

/** null si la tasa es aceptable; si no, el motivo para no guardarla. */
export function motivoRechazo(
  nueva: number,
  vigente: number | null,
): string | null {
  if (!Number.isFinite(nueva) || nueva <= 0) return `valor inválido (${nueva})`;
  if (vigente && Math.abs(nueva / vigente - 1) > VARIACION_MAXIMA)
    return `cambia más de ±${VARIACION_MAXIMA * 100} % respecto a la vigente (${vigente} → ${nueva})`;
  return null;
}
