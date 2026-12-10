import { Injectable } from '@nestjs/common';
import { NotFoundError } from '../../../shared/domain/errors';
import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import {
  claveDesdeNombre,
  type MetodoPago,
  type Moneda,
} from '../domain/metodo-pago';
import {
  type CambiosMetodoPago,
  MetodosPagoRepository,
} from './metodos-pago.repository';

@Injectable()
export class MetodosPagoService {
  constructor(private readonly repo: MetodosPagoRepository) {}

  listar(
    page: PageRequest,
    filtro: { activo?: boolean },
  ): Promise<Paginated<MetodoPago>> {
    return this.repo.listar(page, filtro);
  }

  crear(datos: {
    nombre: string;
    moneda: Moneda;
    clave?: string;
    orden: number;
  }): Promise<MetodoPago> {
    return this.repo.crear({
      nombre: datos.nombre,
      moneda: datos.moneda,
      clave: datos.clave ?? claveDesdeNombre(datos.nombre),
      orden: datos.orden,
      activo: true,
    });
  }

  async actualizar(
    id: string,
    cambios: CambiosMetodoPago,
  ): Promise<MetodoPago> {
    const metodo = await this.repo.actualizar(id, cambios);
    if (!metodo) throw new NotFoundError('Método de pago no encontrado');
    return metodo;
  }
}
