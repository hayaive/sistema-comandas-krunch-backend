import { Injectable } from '@nestjs/common';
import { DataSource, type Repository } from 'typeorm';
import { definidos } from '../../../shared/domain/objects';
import {
  offsetOf,
  type PageRequest,
  Paginated,
} from '../../../shared/domain/pagination';
import { one } from '../../../shared/infrastructure/typeorm/sql';
import { CatalogoRepository } from '../application/catalogo.repository';
import type {
  Categoria,
  FiltroPlatos,
  FotoPlato,
  NuevaCategoria,
  NuevoPlato,
  Plato,
} from '../domain/catalogo';
import { CategoriaEntity, PlatoEntity } from './catalogo.entities';

const aPlato = (p: PlatoEntity): Plato => ({ ...p, precio: p.precioUsd });

@Injectable()
export class TypeormCatalogoRepository extends CatalogoRepository {
  private readonly categorias: Repository<CategoriaEntity>;
  private readonly platos: Repository<PlatoEntity>;

  constructor(private readonly db: DataSource) {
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

  async tasaVigente(): Promise<number | null> {
    const r = await one<{ tasa: number }>(
      this.db,
      'SELECT tasa FROM tasa_historial ORDER BY creado_el DESC LIMIT 1',
    );
    return r?.tasa ?? null;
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
    return Paginated.of(items.map(aPlato), total, page);
  }

  async obtenerPlato(id: string): Promise<Plato | null> {
    const p = await this.platos.findOneBy({ id });
    return p ? aPlato(p) : null;
  }

  async crearPlato(datos: NuevoPlato): Promise<Plato> {
    const { id } = await this.platos.save(this.platos.create(datos));
    return aPlato((await this.platos.findOneBy({ id }))!);
  }

  async actualizarPlato(
    id: string,
    cambios: Partial<NuevoPlato>,
  ): Promise<Plato | null> {
    const valores = definidos(cambios);
    if (Object.keys(valores).length > 0)
      await this.platos.update({ id }, valores);
    const p = await this.platos.findOneBy({ id });
    return p ? aPlato(p) : null;
  }

  async borrarPlato(id: string): Promise<boolean> {
    return ((await this.platos.delete({ id })).affected ?? 0) > 0;
  }
  async guardarFotoPlato(id: string, foto: FotoPlato): Promise<Plato | null> {
    const plato = await this.platos.findOneBy({ id });
    if (!plato) return null;
    const version = Date.now();
    await this.db.transaction(async (tx) => {
      await tx.query(
        `insert into plato_fotos (plato_id, tipo, datos, actualizado_el)
         values ($1, $2, $3, now())
         on conflict (plato_id) do update
           set tipo = excluded.tipo, datos = excluded.datos, actualizado_el = now()`,
        [id, foto.tipo, foto.datos],
      );
      await tx.query('update platos set foto_url = $2 where id = $1', [
        id,
        `/platos/${id}/foto?v=${version}`,
      ]);
    });
    return aPlato((await this.platos.findOneBy({ id }))!);
  }

  async borrarFotoPlato(id: string): Promise<Plato | null> {
    const plato = await this.platos.findOneBy({ id });
    if (!plato) return null;
    await this.db.transaction(async (tx) => {
      await tx.query('delete from plato_fotos where plato_id = $1', [id]);
      await tx.query("update platos set foto_url = '' where id = $1", [id]);
    });
    return aPlato((await this.platos.findOneBy({ id }))!);
  }

  async fotoPlato(id: string): Promise<FotoPlato | null> {
    const fila = await one<FotoPlato>(
      this.db,
      'select tipo, datos from plato_fotos where plato_id = $1',
      [id],
    );
    return fila ?? null;
  }
}
