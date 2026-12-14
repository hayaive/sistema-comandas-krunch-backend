import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { ConflictError } from '../../../shared/domain/errors';
import {
  offsetOf,
  type PageRequest,
  Paginated,
} from '../../../shared/domain/pagination';
import { one, rows } from '../../../shared/infrastructure/typeorm/sql';
import {
  type CobroTx,
  type MetodoCobro,
  PagosRepository,
} from '../application/pagos.repository';
import type { CalculoPago, PagoVista } from '../domain/pago';

const SELECT_VISTA = `
  SELECT pg.id, pg.numero, pg.pedido_id AS "pedidoId", pe.numero_dia AS "numeroDia",
         json_build_object('id', m.id, 'nombre', m.nombre, 'moneda', m.moneda) AS metodo,
         pg.monto_usd AS "montoUsd", pg.monto_bs AS "montoBs", pg.tasa_bcv AS "tasaBcv",
         json_build_object('id', u.id, 'nombre', u.nombre) AS "cobradoPor",
         pg.creado_el AS "creadoEl"
    FROM pagos pg
    JOIN pedidos pe ON pe.id = pg.pedido_id
    JOIN metodos_pago m ON m.id = pg.metodo_id
    JOIN usuarios u ON u.id = pg.cobrado_por_id`;

const WHERE_JORNADA = `
  WHERE pe.jornada_id = coalesce($1::uuid, (SELECT id FROM jornadas WHERE cerrada_el IS NULL))
    AND pe.estado = 'pagado'`;

class TypeormCobroTx implements CobroTx {
  constructor(private readonly m: EntityManager) {}

  async marcarPagado(pedidoId: string): Promise<{ totalUsd: number } | null> {
    const r = await one<{ totalUsd: number }>(
      this.m,
      `UPDATE pedidos SET estado = 'pagado', cobrado_el = now()
        WHERE id = $1 AND estado = 'cobrar'
       RETURNING total_usd AS "totalUsd"`,
      [pedidoId],
    );
    return r ?? null;
  }

  async estadoDe(pedidoId: string): Promise<string | null> {
    return (
      (
        await one<{ estado: string }>(
          this.m,
          'SELECT estado FROM pedidos WHERE id = $1',
          [pedidoId],
        )
      )?.estado ?? null
    );
  }

  async tasaVigente(): Promise<number> {
    const r = await one<{ tasa: number }>(
      this.m,
      'SELECT tasa FROM tasa_historial ORDER BY creado_el DESC LIMIT 1',
    );
    if (!r) throw new ConflictError('No hay tasa BCV registrada');
    return r.tasa;
  }

  async insertarPago(
    p: CalculoPago & {
      pedidoId: string;
      metodoId: string;
      cobradoPorId: string;
    },
  ): Promise<string> {
    const r = await one<{ id: string }>(
      this.m,
      `INSERT INTO pagos (pedido_id, metodo_id, monto_usd, monto_bs, tasa_bcv, cobrado_por_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [
        p.pedidoId,
        p.metodoId,
        p.montoUsd,
        p.montoBs,
        p.tasaBcv,
        p.cobradoPorId,
      ],
    );
    return r!.id;
  }
}

@Injectable()
export class TypeormPagosRepository extends PagosRepository {
  constructor(private readonly db: DataSource) {
    super();
  }

  async metodo(id: string): Promise<MetodoCobro | null> {
    return (
      (await one<MetodoCobro>(
        this.db,
        'SELECT id, nombre, moneda, activo FROM metodos_pago WHERE id = $1',
        [id],
      )) ?? null
    );
  }

  transaccionCobro<T>(fn: (tx: CobroTx) => Promise<T>): Promise<T> {
    return this.db.transaction((m) => fn(new TypeormCobroTx(m)));
  }

  async obtener(id: string): Promise<PagoVista | null> {
    return (
      (await one<PagoVista>(this.db, `${SELECT_VISTA} WHERE pg.id = $1`, [
        id,
      ])) ?? null
    );
  }

  async listarPorJornada(
    page: PageRequest,
    jornadaId?: string,
  ): Promise<Paginated<PagoVista>> {
    const [items, total] = await Promise.all([
      rows<PagoVista>(
        this.db,
        `${SELECT_VISTA} ${WHERE_JORNADA} ORDER BY pg.creado_el LIMIT $2 OFFSET $3`,
        [jornadaId ?? null, page.limit, offsetOf(page)],
      ),
      one<{ n: number }>(
        this.db,
        `SELECT count(*)::int AS n FROM pagos pg JOIN pedidos pe ON pe.id = pg.pedido_id ${WHERE_JORNADA}`,
        [jornadaId ?? null],
      ),
    ]);
    return Paginated.of(items, total?.n ?? 0, page);
  }
}
