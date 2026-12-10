import { Injectable } from '@nestjs/common';
import { DataSource, type Repository } from 'typeorm';
import { definidos } from '../../../shared/domain/objects';
import {
  offsetOf,
  type PageRequest,
  Paginated,
} from '../../../shared/domain/pagination';
import { CatalogoRepository } from '../application/catalogo.repository';
import type {
  Categoria,
  FiltroPlatos,
  NuevaCategoria,
  NuevoPlato,
  Plato,
} from '../domain/catalogo';
import { CategoriaEntity, PlatoEntity } from './catalogo.entities';

@Injectable()
export class TypeormCatalogoRepository extends CatalogoRepository {
  private readonly categorias: Repository<CategoriaEntity>;
  private readonly platos: Repository<PlatoEntity>;

  constructor(db: DataSource) {
    super();
    this.categorias = db.getRepository(CategoriaEntity);
    this.platos = db.getRepository(PlatoEntity);
  }

  async listarCategorias(page: PageRequest): Promise<Paginated<Categoria>> {
    const [items, total] = await this.categorias.findAndCount({
      order: { orden: 'ASC', nombre: 'ASC' },
      skip: offsetOf(page),
      take: page.limit,
    });
    return Paginated.of(items, total, page);
  }

  existeCategoria(id: string): Promise<boolean> {
    return this.categorias.existsBy({ id });
  }

  crearCategoria(datos: NuevaCategoria): Promise<Categoria> {
    return this.categorias.save(this.categorias.create(datos));
  }

  async actualizarCategoria(
    id: string,
    cambios: Partial<NuevaCategoria>,
  ): Promise<Categoria | null> {
    const valores = definidos(cambios);
    if (Object.keys(valores).length > 0)
      await this.categorias.update({ id }, valores);
    return this.categorias.findOneBy({ id });
  }

  async borrarCategoria(id: string): Promise<boolean> {
    return ((await this.categorias.delete({ id })).affected ?? 0) > 0;
  }

  async listarPlatos(
    page: PageRequest,
    filtro: FiltroPlatos,
  ): Promise<Paginated<Plato>> {
    const [items, total] = await this.platos.findAndCount({
      where: definidos(filtro),
      order: { orden: 'ASC', nombre: 'ASC' },
      skip: offsetOf(page),
      take: page.limit,
    });
    return Paginated.of(items, total, page);
  }

  obtenerPlato(id: string): Promise<Plato | null> {
    return this.platos.findOneBy({ id });
  }

  async crearPlato(datos: NuevoPlato): Promise<Plato> {
    const { id } = await this.platos.save(this.platos.create(datos));
    return (await this.platos.findOneBy({ id }))!;
  }

  async actualizarPlato(
    id: string,
    cambios: Partial<NuevoPlato>,
  ): Promise<Plato | null> {
    const valores = definidos(cambios);
    if (Object.keys(valores).length > 0)
      await this.platos.update({ id }, valores);
    return this.platos.findOneBy({ id });
  }

  async borrarPlato(id: string): Promise<boolean> {
    return ((await this.platos.delete({ id })).affected ?? 0) > 0;
  }
}
