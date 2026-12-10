import { Injectable } from '@nestjs/common';
import { NotFoundError } from '../../../shared/domain/errors';
import {
  type SesionesPorDia,
  type SesionVista,
  validarRango,
} from '../domain/sesion';
import { SesionesRepository } from './sesiones.repository';

@Injectable()
export class SesionesService {
  constructor(private readonly repo: SesionesRepository) {}

  async ultima(usuarioId: string): Promise<SesionVista | null> {
    await this.exigirUsuario(usuarioId);
    return this.repo.ultima(usuarioId);
  }

  async porDia(
    usuarioId: string,
    desde?: string,
    hasta?: string,
  ): Promise<SesionesPorDia> {
    await this.exigirUsuario(usuarioId);
    const rango = await this.repo.resolverRango(desde, hasta);
    validarRango(rango.desde, rango.hasta);
    const dias = await this.repo.contarPorDia(
      usuarioId,
      rango.desde,
      rango.hasta,
    );
    return { ...rango, total: dias.reduce((s, d) => s + d.sesiones, 0), dias };
  }

  private async exigirUsuario(usuarioId: string): Promise<void> {
    if (!(await this.repo.existeUsuario(usuarioId)))
      throw new NotFoundError('Usuario no encontrado');
  }
}
