import { Injectable } from '@nestjs/common';
import { ConflictError, NotFoundError } from '../../../shared/domain/errors';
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

  async eliminar(id: string): Promise<void> {
    const pagos = await this.repo.contarPagos(id);
    if (pagos > 0)
      throw new ConflictError(
        'Ese método ya tiene cobros registrados: no se puede eliminar, desactívalo para que deje de ofrecerse al cobrar',
      );
    const eliminado = await this.repo.eliminar(id);
    if (!eliminado) throw new NotFoundError('Método de pago no encontrado');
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
