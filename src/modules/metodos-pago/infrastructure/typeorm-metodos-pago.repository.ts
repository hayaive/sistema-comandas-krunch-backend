import { Injectable } from '@nestjs/common';
import { DataSource, type Repository } from 'typeorm';
import { definidos } from '../../../shared/domain/objects';
import {
  offsetOf,
  type PageRequest,
  Paginated,
} from '../../../shared/domain/pagination';
import {
  type CambiosMetodoPago,
  MetodosPagoRepository,
  type NuevoMetodoPago,
} from '../application/metodos-pago.repository';
import type { MetodoPago } from '../domain/metodo-pago';
import { MetodoPagoEntity } from './metodo-pago.entity';

@Injectable()
export class TypeormMetodosPagoRepository extends MetodosPagoRepository {
  private readonly metodos: Repository<MetodoPagoEntity>;

  constructor(db: DataSource) {
    super();
    this.metodos = db.getRepository(MetodoPagoEntity);
  }

  async listar(
    page: PageRequest,
    filtro: { activo?: boolean },
  ): Promise<Paginated<MetodoPago>> {
    const [items, total] = await this.metodos.findAndCount({
      where: definidos(filtro),
      order: { orden: 'ASC', nombre: 'ASC' },
      skip: offsetOf(page),
      take: page.limit,
    });
    return Paginated.of(items, total, page);
  }

  crear(datos: NuevoMetodoPago): Promise<MetodoPago> {
    return this.metodos.save(this.metodos.create(datos));
  }

  obtener(id: string): Promise<MetodoPago | null> {
    return this.metodos.findOneBy({ id });
  }

  async contarPagos(id: string): Promise<number> {
    const filas: { total: string }[] = await this.metodos.manager.query(
      'select count(*)::text as total from pagos where metodo_id = $1',
      [id],
    );
    return Number(filas[0]?.total ?? 0);
  }

  async eliminar(id: string): Promise<boolean> {
    const resultado = await this.metodos.delete({ id });
    return (resultado.affected ?? 0) > 0;
  }

  async actualizar(
    id: string,
    cambios: CambiosMetodoPago,
  ): Promise<MetodoPago | null> {
    const valores = definidos(cambios);
    if (Object.keys(valores).length > 0)
      await this.metodos.update({ id }, valores);
    return this.metodos.findOneBy({ id });
  }
}
