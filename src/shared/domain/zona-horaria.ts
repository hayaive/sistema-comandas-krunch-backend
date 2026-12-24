import { InvalidInputError } from './errors';

/** Zona horaria del negocio (Venezuela, sin horario de verano). */
export const ZONA_NEGOCIO = 'America/Caracas';

/** Desfase (ms) de `zona` respecto a UTC en el instante dado. */
function desfaseMs(zona: string, instante: Date): number {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: zona,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instante);
  const v = Object.fromEntries(partes.map((p) => [p.type, Number(p.value)]));
  const comoUtc = Date.UTC(
    v.year,
    v.month - 1,
    v.day,
    v.hour,
    v.minute,
    v.second,
  );
  return comoUtc - Math.floor(instante.getTime() / 1000) * 1000;
}

/** Instante UTC de una hora de pared (YYYY-MM-DDTHH:mm:ss) en `zona`. */
function paredAInstante(pared: string, zona: string): Date {
  const comoUtc = new Date(`${pared}Z`);
  if (Number.isNaN(comoUtc.getTime()))
    throw new InvalidInputError(`Fecha no válida: ${pared}`);
  const desfase = desfaseMs(zona, comoUtc);
  return new Date(comoUtc.getTime() - desfase);
}

const SOLO_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const SIN_ZONA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

/**
 * Normaliza un extremo del rango histórico a instante ISO (UTC):
 * - `YYYY-MM-DD` se lee en hora del negocio (America/Caracas): «desde» es
 *   el inicio de ese día y «hasta» el inicio del día siguiente (día
 *   incluido completo), sin importar la zona del servidor ni del cliente.
 * - Fecha-hora sin zona se interpreta en hora del negocio.
 * - Fecha-hora con Z/desfase se respeta tal cual.
 */
export function extremoRangoNegocio(
  valor: string,
  extremo: 'desde' | 'hasta',
  zona: string = ZONA_NEGOCIO,
): string {
  const texto = valor.trim();
  if (SOLO_FECHA.test(texto)) {
    const pared = `${texto}T00:00:00`;
    const inicio = paredAInstante(pared, zona);
    return extremo === 'desde'
      ? inicio.toISOString()
      : new Date(inicio.getTime() + 86_400_000).toISOString();
  }
  if (SIN_ZONA.test(texto)) {
    const pared = texto.length === 16 ? `${texto}:00` : texto;
    return paredAInstante(pared.slice(0, 19), zona).toISOString();
  }
  const instante = new Date(texto);
  if (Number.isNaN(instante.getTime()))
    throw new InvalidInputError(`Fecha no válida: ${valor}`);
  return instante.toISOString();
}

/** Rango [desde, hasta) del histórico, ya en instantes UTC. */
export function rangoNegocio(
  desde: string,
  hasta: string,
): { desde: string; hasta: string } {
  const d = extremoRangoNegocio(desde, 'desde');
  const h = extremoRangoNegocio(hasta, 'hasta');
  if (d >= h)
    throw new InvalidInputError('«desde» debe ser anterior a «hasta»');
  return { desde: d, hasta: h };
}
