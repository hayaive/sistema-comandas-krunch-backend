import { Injectable, Logger } from '@nestjs/common';
import { FuenteTasa, FuenteTasaError } from '../application/tasa.repository';
import { parsearTasaBcv } from '../domain/bcv';

const BCV_URL = 'https://www.bcv.org.ve/';
const RESPALDO_URL = 'https://ve.dolarapi.com/v1/dolares/oficial';
const TIMEOUT_MS = 15_000;

/** fetch nativo con verificación TLS normal (nunca se desactiva). */
async function get(url: string): Promise<Response> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; krunch-api)' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

/** Primaria: página oficial del BCV (no tiene API). Respaldo: dolarapi (`promedio`). */
@Injectable()
export class FuenteTasaBcv extends FuenteTasa {
  private readonly logger = new Logger('TasaBCV');

  async obtener(): Promise<{ tasa: number; fuente: string }> {
    try {
      const tasa = parsearTasaBcv(await (await get(BCV_URL)).text());
      if (!Number.isFinite(tasa))
        throw new Error('no se encontró #dolar en la página');
      return { tasa, fuente: 'bcv.org.ve' };
    } catch (e) {
      this.logger.warn(`BCV falló (${(e as Error).message}); uso el respaldo`);
    }
    try {
      const body = (await (await get(RESPALDO_URL)).json()) as {
        promedio?: unknown;
      };
      if (typeof body.promedio !== 'number')
        throw new Error('respuesta sin «promedio» numérico');
      return { tasa: body.promedio, fuente: 'dolarapi.com' };
    } catch (e) {
      throw new FuenteTasaError(
        `No se pudo leer la tasa del BCV ni del respaldo (${(e as Error).message})`,
      );
    }
  }
}
