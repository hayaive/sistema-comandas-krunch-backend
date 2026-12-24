import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager, type Repository } from 'typeorm';
import { ConflictError } from '../../../shared/domain/errors';
import { definidos } from '../../../shared/domain/objects';
import {
  offsetOf,
  type PageRequest,
  Paginated,
} from '../../../shared/domain/pagination';
import { one, rows } from '../../../shared/infrastructure/typeorm/sql';
import { CatalogoRepository } from '../application/catalogo.repository';
import type {
  Categoria,
  FiltroPlatos,
  FotoPlato,
  MovimientoStock,
  NuevaCategoria,
  NuevoPlato,
  Plato,
} from '../domain/catalogo';
import { CategoriaEntity, PlatoEntity } from './catalogo.entities';

const aPlato = (p: PlatoEntity): Plato => ({
  ...p,
  precio: p.precioUsd,
  agotadoPorStock: p.stockCantidad !== null && p.stockCantidad === 0,
});

const SELECT_MOVIMIENTO = `
  SELECT m.id, m.plato_id AS "platoId", m.delta,
         m.saldo_resultante AS "saldoResultante", m.motivo,
         m.pedido_id AS "pedidoId", m.usuario_id AS "usuarioId",
         u.nombre AS "usuarioNombre", m.creado_el AS "creadoEl"
    FROM stock_movimientos m
    LEFT JOIN usuarios u ON u.id = m.usuario_id`;

/** Inserta el movimiento y lo devuelve ya con el nombre del usuario. */
async function registrarMovimiento(
  m: EntityManager,
  platoId: string,
  delta: number,
  saldoResultante: number,
  motivo: string,
  pedidoId: string | null,
  usuarioId: string | null,
): Promise<MovimientoStock> {
  const fila = await one<{ id: string }>(
    m,
    `INSERT INTO stock_movimientos
       (plato_id, delta, saldo_resultante, motivo, pedido_id, usuario_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [platoId, delta, saldoResultante, motivo, pedidoId, usuarioId],
  );
  return (await one<MovimientoStock>(
    m,
    `${SELECT_MOVIMIENTO} WHERE m.id = $1`,
    [fila!.id],
  ))!;
}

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

  crearPlato(datos: NuevoPlato, usuarioId?: string): Promise<Plato> {
    return this.db.transaction(async (m) => {
      const repo = m.getRepository(PlatoEntity);
      const { id } = await repo.save(repo.create(datos));
      /* Nacer con control deja su movimiento «inicial» (también en 0:
         el historial explica por qué nació agotado). */
      if (datos.stockCantidad !== null)
        await registrarMovimiento(
          m,
          id,
          datos.stockCantidad,
          datos.stockCantidad,
          'inicial',
          null,
          usuarioId ?? null,
        );
      return aPlato((await repo.findOneBy({ id }))!);
    });
  }

  actualizarPlato(
    id: string,
    cambios: Partial<NuevoPlato>,
    usuarioId?: string,
  ): Promise<Plato | null> {
    return this.db.transaction(async (m) => {
      /* FOR UPDATE: la diferencia de stock se calcula contra el saldo real,
         sin ventana frente a una venta o un ajuste simultáneos. */
      const actual = await one<{ stockCantidad: number | null }>(
        m,
        'SELECT stock_cantidad AS "stockCantidad" FROM platos WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!actual) return null;
      const valores = definidos(cambios);
      if (Object.keys(valores).length > 0)
        await m.update(PlatoEntity, { id }, valores);
      if (
        cambios.stockCantidad !== undefined &&
        cambios.stockCantidad !== actual.stockCantidad
      ) {
        /* Activar (null→N), corregir (N→M) o desactivar (N→null, saldo 0
           en el historial: ya no hay control que contar). */
        await registrarMovimiento(
          m,
          id,
          (cambios.stockCantidad ?? 0) - (actual.stockCantidad ?? 0),
          cambios.stockCantidad ?? 0,
          'ajuste',
          null,
          usuarioId ?? null,
        );
      }
      const p = await m.getRepository(PlatoEntity).findOneBy({ id });
      return p ? aPlato(p) : null;
    });
  }

  ajustarStock(
    id: string,
    delta: number,
    motivo: string,
    usuarioId: string,
  ): Promise<{ plato: Plato; movimiento: MovimientoStock } | null> {
    return this.db.transaction(async (m) => {
      /* UPDATE con guarda: atómico, el saldo nunca queda negativo aunque
         dos ajustes (o una venta) compitan por la misma fila. */
      const actualizado = await one<{
        nombre: string;
        stockCantidad: number;
      }>(
        m,
        `UPDATE platos SET stock_cantidad = stock_cantidad + $2
          WHERE id = $1 AND stock_cantidad IS NOT NULL
            AND stock_cantidad + $2 >= 0
         RETURNING nombre, stock_cantidad AS "stockCantidad"`,
        [id, delta],
      );
      if (!actualizado) {
        const actual = await one<{
          nombre: string;
          stockCantidad: number | null;
        }>(
          m,
          'SELECT nombre, stock_cantidad AS "stockCantidad" FROM platos WHERE id = $1',
          [id],
        );
        if (!actual) return null;
        if (actual.stockCantidad === null)
          throw new ConflictError(
            `«${actual.nombre}» no tiene control de stock: actívalo en su ficha antes de ajustarlo`,
            { platoId: id },
          );
        throw new ConflictError(
          `El ajuste dejaría el stock de «${actual.nombre}» en negativo: quedan ${actual.stockCantidad} y el ajuste es ${delta}`,
          { platoId: id, stockCantidad: actual.stockCantidad, delta },
        );
      }
      const movimiento = await registrarMovimiento(
        m,
        id,
        delta,
        actualizado.stockCantidad,
        motivo,
        null,
        usuarioId,
      );
      const plato = aPlato(
        (await m.getRepository(PlatoEntity).findOneBy({ id }))!,
      );
      return { plato, movimiento };
    });
  }

  async historialStock(
    id: string,
    limite: number,
  ): Promise<MovimientoStock[] | null> {
    if (!(await this.platos.existsBy({ id }))) return null;
    return rows<MovimientoStock>(
      this.db,
      `${SELECT_MOVIMIENTO} WHERE m.plato_id = $1 ORDER BY m.numero DESC LIMIT $2`,
      [id, limite],
    );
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
