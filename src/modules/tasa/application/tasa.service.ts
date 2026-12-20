import { Injectable, Logger } from '@nestjs/common';
import { ConflictError, NotFoundError } from '../../../shared/domain/errors';
import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import { motivoRechazo, redondearTasa } from '../domain/bcv';
import {
  esMismaTasa,
  type TasaHistorialVista,
  type TasaVista,
} from '../domain/tasa';
import { FuenteTasa, TasaRepository } from './tasa.repository';

@Injectable()
export class TasaService {
  private readonly logger = new Logger('TasaBCV');

  constructor(
    private readonly repo: TasaRepository,
    private readonly fuente: FuenteTasa,
  ) {}

  async vigente(): Promise<TasaVista> {
    const tasa = await this.repo.vigente();
    if (!tasa) throw new NotFoundError('No hay tasa BCV registrada');
    return tasa;
  }

  /**
   * Cambiar la tasa agrega un registro inmutable (§7.9); si es igual a la
   * vigente no inserta. Guarda de salto: una variación mayor de ±50 %
   * respecto a la vigente (un dedazo: 939 → 93,9) se rechaza salvo
   * confirmación explícita (confirmarSalto). La tasa de la semilla no
   * sirve de referencia, igual que en la sincronización BCV.
   */
  async cambiar(
    tasa: number,
    usuarioId: string,
    confirmarSalto = false,
  ): Promise<{ cambiada: boolean; tasa: TasaVista }> {
    const vigente = await this.repo.vigente();
    if (vigente && esMismaTasa(vigente.tasa, tasa))
      return { cambiada: false, tasa: vigente };
    if (vigente && vigente.origen !== 'semilla' && !confirmarSalto) {
      const rechazo = motivoRechazo(tasa, vigente.tasa);
      if (rechazo)
        throw new ConflictError(
          `La tasa manual ${rechazo}. Si es correcta, repite con confirmarSalto: true`,
          {
            tasaVigente: vigente.tasa,
            tasaNueva: tasa,
            requiereConfirmacion: true,
          },
        );
    }
    return {
      cambiada: true,
      tasa: await this.repo.registrar(tasa, 'manual', usuarioId),
    };
  }

  /**
   * Trae la tasa oficial (BCV, o el respaldo) y la registra con origen «bcv» si
   * cambió. Un valor absurdo (≤ 0, no numérico o ±50 % de la vigente) no se
   * guarda: ConflictError. Si ninguna fuente responde: FuenteTasaError.
   */
  async sincronizarBcv(): Promise<{
    cambiada: boolean;
    fuente: string;
    tasa: TasaVista;
  }> {
    const [leida, vigente] = await Promise.all([
      this.fuente.obtener(),
      this.repo.vigente(),
    ]);
    const tasa = redondearTasa(leida.tasa);
    // La tasa de la semilla es un valor de ejemplo: no sirve de referencia para la sanidad.
    const referencia =
      vigente && vigente.origen !== 'semilla' ? vigente.tasa : null;
    const rechazo = motivoRechazo(tasa, referencia);
    if (rechazo) {
      this.logger.warn(`Tasa de ${leida.fuente} descartada: ${rechazo}`);
      throw new ConflictError(`La tasa recibida no es confiable: ${rechazo}`, {
        fuente: leida.fuente,
        tasaRecibida: leida.tasa,
      });
    }
    if (vigente && esMismaTasa(vigente.tasa, tasa))
      return { cambiada: false, fuente: leida.fuente, tasa: vigente };
    const nueva = await this.repo.registrar(tasa, 'bcv', null);
    this.logger.log(`Tasa ${tasa} registrada desde ${leida.fuente}`);
    return { cambiada: true, fuente: leida.fuente, tasa: nueva };
  }

  historial(page: PageRequest): Promise<Paginated<TasaHistorialVista>> {
    return this.repo.historial(page);
  }
}
