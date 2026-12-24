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
import type { CalculoPago, PagoVista, VentaHistorial } from '../domain/pago';

const SELECT_VISTA = `
  SELECT pg.id, pg.numero, pg.pedido_id AS "pedidoId", pe.numero_dia AS "numeroDia",
         json_build_object('id', m.id, 'nombre', m.nombre, 'moneda', m.moneda) AS metodo,
         pg.monto_usd AS "montoUsd", pg.monto_bs AS "montoBs", pg.tasa_bcv AS "tasaBcv",
         pg.vuelto_usd AS "vueltoUsd", pg.vuelto_bs AS "vueltoBs",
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
      `INSERT INTO pagos (pedido_id, metodo_id, monto_usd, monto_bs, tasa_bcv, vuelto_usd, vuelto_bs, cobrado_por_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [
        p.pedidoId,
        p.metodoId,
        p.montoUsd,
        p.montoBs,
        p.tasaBcv,
        p.vueltoUsd,
        p.vueltoBs,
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

  /** Solo ventas cobradas: en cocina o por cobrar aún no es venta;
   * el rango va por fecha de cobro, no de creación (Elis 2026-12-24). */
  async historialVentas(
    desde: string,
    hasta: string,
  ): Promise<Paginated<VentaHistorial>> {
    const [items, total] = await Promise.all([
      rows<VentaHistorial>(
        this.db,
        `SELECT p.id, j.numero AS "jornadaNumero", p.numero_dia AS "numeroDia",
              p.estado, p.referencia, p.total_usd AS "totalUsd", p.total_bs AS "totalBs", p.tasa_bcv AS "tasaBcv",
              p.creado_el AS "creadoEl", p.cobrado_el AS "cobradoEl",
              p.anulado_el AS "anuladoEl", p.motivo_anulacion AS "motivoAnulacion",
              json_build_object('id', t.id, 'nombre', t.nombre) AS "tomadoPor",
              CASE WHEN a.id IS NULL THEN NULL
                   ELSE json_build_object('id', a.id, 'nombre', a.nombre) END AS "anuladoPor",
              coalesce((SELECT json_agg(json_build_object('nombrePlato', i.nombre_plato,
                                  'moneda', i.moneda, 'precio', i.precio, 'precioUsd', i.precio_usd,
                                  'precioBs', i.precio_bs, 'cantidad', i.cantidad)
                                  ORDER BY i.nombre_plato, i.id)
                          FROM pedido_items i WHERE i.pedido_id = p.id), '[]') AS items,
              coalesce((SELECT json_agg(json_build_object('numero', pg.numero,
                                  'metodo', m.nombre, 'montoUsd', pg.monto_usd,
                                  'montoBs', pg.monto_bs, 'tasaBcv', pg.tasa_bcv,
                                  'vueltoUsd', pg.vuelto_usd, 'vueltoBs', pg.vuelto_bs,
                                  'cobradoPor', u.nombre, 'creadoEl', pg.creado_el)
                                  ORDER BY pg.numero)
                          FROM pagos pg
                          JOIN metodos_pago m ON m.id = pg.metodo_id
                          JOIN usuarios u ON u.id = pg.cobrado_por_id
                         WHERE pg.pedido_id = p.id), '[]') AS pagos
         FROM pedidos p
         JOIN jornadas j ON j.id = p.jornada_id
         JOIN usuarios t ON t.id = p.tomado_por_id
         LEFT JOIN usuarios a ON a.id = p.anulado_por_id
        WHERE p.estado = 'pagado' AND p.cobrado_el >= $1::timestamptz AND p.cobrado_el < $2::timestamptz
        ORDER BY p.cobrado_el DESC
        LIMIT 1000`,
        [desde, hasta],
      ),
      one<{ n: number }>(
        this.db,
        `SELECT count(*)::int AS n FROM pedidos
          WHERE estado = 'pagado' AND cobrado_el >= $1::timestamptz AND cobrado_el < $2::timestamptz`,
        [desde, hasta],
      ),
    ]);
    return Paginated.of(items, total?.n ?? 0, { page: 1, limit: 1000 });
  }
}
