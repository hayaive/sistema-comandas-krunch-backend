import { Injectable } from '@nestjs/common';
import { NotFoundError } from '../../../shared/domain/errors';
import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import {
  esMismaTasa,
  type TasaHistorialVista,
  type TasaVista,
} from '../domain/tasa';
import { TasaRepository } from './tasa.repository';

@Injectable()
export class TasaService {
  constructor(private readonly repo: TasaRepository) {}

  async vigente(): Promise<TasaVista> {
    const tasa = await this.repo.vigente();
    if (!tasa) throw new NotFoundError('No hay tasa BCV registrada');
    return tasa;
  }

  /** Cambiar la tasa agrega un registro inmutable (§7.9); si es igual a la vigente no inserta. */
  async cambiar(
    tasa: number,
    usuarioId: string,
  ): Promise<{ cambiada: boolean; tasa: TasaVista }> {
    const vigente = await this.repo.vigente();
    if (vigente && esMismaTasa(vigente.tasa, tasa))
      return { cambiada: false, tasa: vigente };
    return { cambiada: true, tasa: await this.repo.registrar(tasa, usuarioId) };
  }

  historial(page: PageRequest): Promise<Paginated<TasaHistorialVista>> {
    return this.repo.historial(page);
  }
}
