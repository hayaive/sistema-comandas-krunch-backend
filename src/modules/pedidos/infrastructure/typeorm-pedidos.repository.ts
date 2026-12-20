import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  offsetOf,
  type PageRequest,
  Paginated,
} from '../../../shared/domain/pagination';
import { one, rows } from '../../../shared/infrastructure/typeorm/sql';
import type { Permiso } from '../../../shared/domain/permiso';
import {
  type FiltroPedidos,
  PedidosRepository,
} from '../application/pedidos.repository';
import type {
  EstadoPedido,
  ItemActual,
  PedidoEditado,
  PedidoNuevo,
  PedidoVista,
  PlatoVendible,
} from '../domain/pedido';

// pedido_items no tiene columna de orden: los items salen por nombre.
const SELECT_VISTA = `
  SELECT p.id, p.jornada_id AS "jornadaId", j.numero AS "jornadaNumero", p.numero_dia AS "numeroDia",
         p.estado, p.tipo, p.referencia, p.nota_general AS "notaGeneral", p.total_usd AS "totalUsd", p.total_bs AS "totalBs", p.tasa_bcv AS "tasaBcv",
         p.creado_el AS "creadoEl", p.listo_el AS "listoEl", p.cobrado_el AS "cobradoEl",
         p.anulado_el AS "anuladoEl", p.motivo_anulacion AS "motivoAnulacion",
         json_build_object('id', t.id, 'nombre', t.nombre) AS "tomadoPor",
         CASE WHEN a.id IS NULL THEN NULL
              ELSE json_build_object('id', a.id, 'nombre', a.nombre) END AS "anuladoPor",
         p.editado_el AS "editadoEn",
         CASE WHEN e.id IS NULL THEN NULL
              ELSE json_build_object('id', e.id, 'nombre', e.nombre) END AS "editadoPor",
         pg.pago AS pago,
         coalesce((SELECT json_agg(json_build_object('id', x.id, 'metodo', xm.nombre, 'moneda', xm.moneda,
                            'montoUsd', x.monto_usd, 'montoBs', x.monto_bs, 'tasaBcv', x.tasa_bcv,
                            'vueltoUsd', x.vuelto_usd, 'vueltoBs', x.vuelto_bs,
                            'creadoEl', x.creado_el) ORDER BY x.numero)
                     FROM pagos x JOIN metodos_pago xm ON xm.id = x.metodo_id
                    WHERE x.pedido_id = p.id), '[]') AS pagos,
         coalesce((SELECT json_agg(json_build_object('id', i.id, 'platoId', i.plato_id,
                            'nombrePlato', i.nombre_plato, 'moneda', i.moneda, 'precio', i.precio,
                            'precioUsd', i.precio_usd, 'precioBs', i.precio_bs,
                            'cantidad', i.cantidad, 'nota', i.nota) ORDER BY i.nombre_plato, i.id)
                     FROM pedido_items i WHERE i.pedido_id = p.id), '[]') AS items
    FROM pedidos p
    JOIN jornadas j ON j.id = p.jornada_id
    JOIN usuarios t ON t.id = p.tomado_por_id
    LEFT JOIN usuarios a ON a.id = p.anulado_por_id
    LEFT JOIN usuarios e ON e.id = p.editado_por_id
    /* LATERAL con LIMIT 1: pago es la PRIMERA parte del cobro (compatibilidad
       con el frontend). Un JOIN directo duplicaba el pedido en el listado y
       rompía la paginación cuando el cobro era mixto; todas las partes van
       en pagos. */
    LEFT JOIN LATERAL (
      SELECT json_build_object('id', x.id, 'metodo', xm.nombre, 'moneda', xm.moneda,
               'montoUsd', x.monto_usd, 'montoBs', x.monto_bs, 'tasaBcv', x.tasa_bcv,
               'vueltoUsd', x.vuelto_usd, 'vueltoBs', x.vuelto_bs,
               'creadoEl', x.creado_el) AS pago
        FROM pagos x JOIN metodos_pago xm ON xm.id = x.metodo_id
       WHERE x.pedido_id = p.id
       ORDER BY x.numero
       LIMIT 1
    ) pg ON true`;

/* Por el prefijo jornada_id usa el índice UNIQUE (jornada_id, numero_dia). */
const WHERE_LISTADO = `
  WHERE p.jornada_id = coalesce($1::uuid, (SELECT id FROM jornadas WHERE cerrada_el IS NULL))
    AND ($2::text[] IS NULL OR p.estado = ANY($2::text[]))`;

@Injectable()
export class TypeormPedidosRepository extends PedidosRepository {
  constructor(private readonly db: DataSource) {
    super();
  }

  platosPorIds(ids: string[]): Promise<PlatoVendible[]> {
    return rows<PlatoVendible>(
      this.db,
      `SELECT id, nombre, precio_usd AS "precioUsd", moneda, disponible FROM platos WHERE id = ANY($1::uuid[])`,
      [ids],
    );
  }

  async tasaVigente(): Promise<number | null> {
    const r = await one<{ tasa: number }>(
      this.db,
      'SELECT tasa FROM tasa_historial ORDER BY creado_el DESC LIMIT 1',
    );
    return r?.tasa ?? null;
  }

  async crear(
    pedido: PedidoNuevo,
    tomadoPorId: string,
    claveIdempotencia?: string,
  ): Promise<string | null> {
    /* Idempotencia: reintentar el envío con la misma clave (doble toque,
       corte de red) devuelve el pedido ya creado, no uno duplicado. */
    if (claveIdempotencia) {
      const previo = await this.porClaveIdempotencia(
        tomadoPorId,
        claveIdempotencia,
      );
      if (previo) return previo;
    }
    try {
      return await this.insertar(pedido, tomadoPorId, claveIdempotencia);
    } catch (e) {
      /* Dos envíos simultáneos con la misma clave: el índice único deja
         pasar uno; el otro rescata el pedido del ganador. */
      if (claveIdempotencia && esViolacionUnica(e)) {
        const previo = await this.porClaveIdempotencia(
          tomadoPorId,
          claveIdempotencia,
        );
        if (previo) return previo;
      }
      throw e;
    }
  }

  async porClaveIdempotencia(
    tomadoPorId: string,
    clave: string,
  ): Promise<string | null> {
    const r = await one<{ id: string }>(
      this.db,
      'SELECT id FROM pedidos WHERE tomado_por_id = $1 AND clave_idempotencia = $2',
      [tomadoPorId, clave],
    );
    return r?.id ?? null;
  }

  private insertar(
    pedido: PedidoNuevo,
    tomadoPorId: string,
    claveIdempotencia?: string,
  ): Promise<string | null> {
    return this.db.transaction(async (m) => {
      // Correlativo atómico (data-model.md): el UPDATE bloquea la fila de la jornada,
      // así dos envíos simultáneos reciben 7 y 8, nunca dos veces el 7.
      const jornada = await one<{ id: string; numero: number }>(
        m,
        `UPDATE jornadas SET ultimo_numero = ultimo_numero + 1
          WHERE cerrada_el IS NULL
         RETURNING id, ultimo_numero AS numero`,
      );
      if (!jornada) return null;

      const creado = await one<{ id: string }>(
        m,
        `INSERT INTO pedidos (jornada_id, numero_dia, tipo, referencia, nota_general, tomado_por_id, total_usd, total_bs, tasa_bcv, clave_idempotencia)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [
          jornada.id,
          jornada.numero,
          pedido.tipo,
          pedido.referencia,
          pedido.notaGeneral,
          tomadoPorId,
          pedido.totalUsd,
          pedido.totalBs,
          pedido.tasaBcv,
          claveIdempotencia ?? null,
        ],
      );
      const items = pedido.items;
      await m.query(
        `INSERT INTO pedido_items (pedido_id, plato_id, nombre_plato, moneda, precio, precio_usd, precio_bs, cantidad, nota)
         SELECT $1, * FROM unnest($2::uuid[], $3::text[], $4::text[], $5::numeric[], $6::numeric[], $7::numeric[], $8::int[], $9::text[])`,
        [
          creado!.id,
          items.map((i) => i.platoId),
          items.map((i) => i.nombrePlato),
          items.map((i) => i.moneda),
          items.map((i) => i.precio),
          items.map((i) => i.precioUsd),
          items.map((i) => i.precioBs),
          items.map((i) => i.cantidad),
          items.map((i) => i.nota),
        ],
      );
      return creado!.id;
    });
  }

  async obtener(id: string): Promise<PedidoVista | null> {
    return (
      (await one<PedidoVista>(this.db, `${SELECT_VISTA} WHERE p.id = $1`, [
        id,
      ])) ?? null
    );
  }

  async listar(
    page: PageRequest,
    filtro: FiltroPedidos,
  ): Promise<Paginated<PedidoVista>> {
    const params = [
      filtro.jornadaId ?? null,
      filtro.estados?.length ? filtro.estados : null,
    ];
    const [items, total] = await Promise.all([
      rows<PedidoVista>(
        this.db,
        `${SELECT_VISTA} ${WHERE_LISTADO} ORDER BY p.numero_dia DESC LIMIT $3 OFFSET $4`,
        [...params, page.limit, offsetOf(page)],
      ),
      one<{ n: number }>(
        this.db,
        `SELECT count(*)::int AS n FROM pedidos p ${WHERE_LISTADO}`,
        params,
      ),
    ]);
    return Paginated.of(items, total?.n ?? 0, page);
  }

  /* Índice parcial pedidos (creado_el) WHERE estado IN ('cocina','cobrar'). */
  async activos(page: PageRequest): Promise<Paginated<PedidoVista>> {
    const [items, total] = await Promise.all([
      rows<PedidoVista>(
        this.db,
        `${SELECT_VISTA} WHERE p.estado IN ('cocina','cobrar') ORDER BY p.creado_el LIMIT $1 OFFSET $2`,
        [page.limit, offsetOf(page)],
      ),
      one<{ n: number }>(
        this.db,
        `SELECT count(*)::int AS n FROM pedidos WHERE estado IN ('cocina','cobrar')`,
      ),
    ]);
    return Paginated.of(items, total?.n ?? 0, page);
  }

  async marcarListo(id: string): Promise<boolean> {
    return !!(await one(
      this.db,
      `UPDATE pedidos SET estado = 'cobrar', listo_el = now()
        WHERE id = $1 AND estado = 'cocina' RETURNING id`,
      [id],
    ));
  }

  async permisosDe(usuarioId: string): Promise<Permiso[]> {
    const filas = await rows<{ clave: Permiso }>(
      this.db,
      `SELECT rp.permiso_clave AS clave
         FROM usuarios u JOIN rol_permisos rp ON rp.rol_id = u.rol_id
        WHERE u.id = $1`,
      [usuarioId],
    );
    return filas.map((f) => f.clave);
  }

  async anular(
    id: string,
    usuarioId: string,
    motivo: string,
    permitirPagado: boolean,
  ): Promise<boolean> {
    return !!(await one(
      this.db,
      `UPDATE pedidos SET estado = 'anulado', anulado_el = now(), anulado_por_id = $2, motivo_anulacion = $3
        WHERE id = $1 AND estado <> 'anulado'
          AND ($4::boolean OR estado <> 'pagado') RETURNING id`,
      [id, usuarioId, motivo, permitirPagado],
    ));
  }

  editar(
    id: string,
    usuarioId: string,
    editar: (
      estado: EstadoPedido,
      items: ItemActual[],
      tasaOriginal: number | null,
      tomadoPorId: string,
    ) => PedidoEditado,
  ): Promise<boolean> {
    return this.db.transaction(async (m) => {
      const pedido = await one<{
        estado: EstadoPedido;
        tasaBcv: number | null;
        tomadoPorId: string;
      }>(
        m,
        'SELECT estado, tasa_bcv AS "tasaBcv", tomado_por_id AS "tomadoPorId" FROM pedidos WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!pedido) return false;
      const actuales = await rows<ItemActual>(
        m,
        `SELECT id, plato_id AS "platoId", nombre_plato AS "nombrePlato", moneda,
                precio, precio_usd AS "precioUsd", precio_bs AS "precioBs"
           FROM pedido_items WHERE pedido_id = $1`,
        [id],
      );
      const p = editar(
        pedido.estado,
        actuales,
        pedido.tasaBcv,
        pedido.tomadoPorId,
      );
      const quedan = p.items.filter((i) => i.id);
      const nuevos = p.items.filter((i) => !i.id);

      await m.query(
        'DELETE FROM pedido_items WHERE pedido_id = $1 AND id <> ALL($2::uuid[])',
        [id, quedan.map((i) => i.id)],
      );
      if (quedan.length)
        await m.query(
          /* precio_bs también: al editar se completa el equivalente en Bs
             de items viejos que no lo traían (tasa snapshot del pedido). */
          `UPDATE pedido_items i SET cantidad = u.cantidad, nota = u.nota, precio_bs = u.precio_bs
             FROM unnest($2::uuid[], $3::int[], $4::text[], $5::numeric[]) AS u(id, cantidad, nota, precio_bs)
            WHERE i.id = u.id AND i.pedido_id = $1`,
          [
            id,
            quedan.map((i) => i.id),
            quedan.map((i) => i.cantidad),
            quedan.map((i) => i.nota),
            quedan.map((i) => i.precioBs),
          ],
        );
      if (nuevos.length)
        await m.query(
          `INSERT INTO pedido_items (pedido_id, plato_id, nombre_plato, moneda, precio, precio_usd, precio_bs, cantidad, nota)
           SELECT $1, * FROM unnest($2::uuid[], $3::text[], $4::text[], $5::numeric[], $6::numeric[], $7::numeric[], $8::int[], $9::text[])`,
          [
            id,
            nuevos.map((i) => i.platoId),
            nuevos.map((i) => i.nombrePlato),
            nuevos.map((i) => i.moneda),
            nuevos.map((i) => i.precio),
            nuevos.map((i) => i.precioUsd),
            nuevos.map((i) => i.precioBs),
            nuevos.map((i) => i.cantidad),
            nuevos.map((i) => i.nota),
          ],
        );
      // No toca jornada, numero_dia, estado, creado_el ni tomado_por_id.
      await m.query(
        `UPDATE pedidos SET tipo = $2, referencia = $3, nota_general = $4, total_usd = $5,
                total_bs = $6, tasa_bcv = $7, editado_el = now(), editado_por_id = $8
          WHERE id = $1`,
        [
          id,
          p.tipo,
          p.referencia,
          p.notaGeneral,
          p.totalUsd,
          p.totalBs,
          p.tasaBcv,
          usuarioId,
        ],
      );
      return true;
    });
  }

  async estadoDe(id: string): Promise<EstadoPedido | null> {
    const r = await one<{ estado: EstadoPedido }>(
      this.db,
      'SELECT estado FROM pedidos WHERE id = $1',
      [id],
    );
    return r?.estado ?? null;
  }
}

/** 23505 = unique_violation de Postgres (índice de idempotencia). */
function esViolacionUnica(e: unknown): boolean {
  const err = e as { code?: string; driverError?: { code?: string } };
  return err?.code === '23505' || err?.driverError?.code === '23505';
}
