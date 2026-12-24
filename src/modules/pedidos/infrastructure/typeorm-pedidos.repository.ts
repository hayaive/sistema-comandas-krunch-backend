import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import {
  offsetOf,
  type PageRequest,
  Paginated,
} from '../../../shared/domain/pagination';
import { ConflictError } from '../../../shared/domain/errors';
import { one, rows } from '../../../shared/infrastructure/typeorm/sql';
import type { Permiso } from '../../../shared/domain/permiso';
import {
  type FiltroPedidos,
  PedidosRepository,
} from '../application/pedidos.repository';
import {
  errorStockInsuficiente,
  type EstadoPedido,
  type ItemActual,
  type PedidoEditado,
  type PedidoNuevo,
  type PedidoVista,
  type PlatoVendible,
} from '../domain/pedido';

/**
 * Aplica deltas de stock (platoId → delta con signo) dentro de la
 * transacción del pedido y deja un movimiento por plato controlado.
 * Atómico: el UPDATE con guarda bloquea la fila y nunca deja saldo
 * negativo; si no alcanza, lanza 409 y la transacción completa se revierte
 * (el pedido no se crea/edita/anula a medias). Platos sin control
 * (stock_cantidad null) o ya borrados se saltan sin movimiento. El orden
 * por platoId evita interbloqueos entre pedidos con los mismos platos.
 * Una DEVOLUCIÓN (delta > 0: anulación o edición a la baja) nunca supera
 * lo que este mismo pedido descontó neto según sus movimientos: si el
 * plato se vendió sin control (o antes de que existiera el stock) y el
 * control se activó con el pedido vivo, anular/editar no inventa stock.
 */
async function aplicarStock(
  m: EntityManager,
  pedidoId: string,
  usuarioId: string,
  motivo: 'venta' | 'anulacion' | 'edicion',
  deltas: Map<string, number>,
): Promise<void> {
  for (const platoId of [...deltas.keys()].sort()) {
    let delta = deltas.get(platoId)!;
    if (delta === 0) continue;
    if (delta > 0) {
      const neto = await one<{ neto: number }>(
        m,
        `SELECT coalesce(sum(delta), 0)::int AS neto
           FROM stock_movimientos WHERE pedido_id = $1 AND plato_id = $2`,
        [pedidoId, platoId],
      );
      delta = Math.min(delta, Math.max(0, -(neto?.neto ?? 0)));
      if (delta === 0) continue;
    }
    const actualizado = await one<{
      nombre: string;
      stockCantidad: number;
    }>(
      m,
      `UPDATE platos SET stock_cantidad = stock_cantidad + $2
        WHERE id = $1 AND stock_cantidad IS NOT NULL
          AND stock_cantidad + $2 >= 0
       RETURNING nombre, stock_cantidad AS "stockCantidad"`,
      [platoId, delta],
    );
    if (!actualizado) {
      const actual = await one<{
        nombre: string;
        stockCantidad: number | null;
      }>(
        m,
        'SELECT nombre, stock_cantidad AS "stockCantidad" FROM platos WHERE id = $1',
        [platoId],
      );
      /* Sin control o plato borrado: nada que mover. */
      if (!actual || actual.stockCantidad === null) continue;
      throw errorStockInsuficiente(
        platoId,
        actual.nombre,
        actual.stockCantidad,
        -delta,
      );
    }
    await m.query(
      `INSERT INTO stock_movimientos
         (plato_id, delta, saldo_resultante, motivo, pedido_id, usuario_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [platoId, delta, actualizado.stockCantidad, motivo, pedidoId, usuarioId],
    );
  }
}

/**
 * Orden de bloqueos único: jornada → pedido → platos. Crear toma la
 * jornada (UPDATE del correlativo) antes que los platos; si editar/anular
 * tomaran el pedido y los platos antes que la jornada, el trigger
 * trg_pedido_jornada_abierta (FOR SHARE al actualizar el pedido) cerraba
 * el ciclo con un crear simultáneo y Postgres abortaba uno (40P01 → 500).
 * Tomar la jornada en FOR SHARE primero serializa sin interbloqueo (y el
 * cierre, que la toma FOR UPDATE, espera a que la edición termine).
 * Devuelve false si el pedido no existe.
 */
async function bloquearJornadaDelPedido(
  m: EntityManager,
  pedidoId: string,
): Promise<boolean> {
  const pedido = await one<{ jornadaId: string }>(
    m,
    'SELECT jornada_id AS "jornadaId" FROM pedidos WHERE id = $1',
    [pedidoId],
  );
  if (!pedido) return false;
  await m.query('SELECT id FROM jornadas WHERE id = $1 FOR SHARE', [
    pedido.jornadaId,
  ]);
  return true;
}

/** Suma cantidades por plato (ignora items cuyo plato ya se borró). */
function cantidadesPorPlato(
  items: { platoId: string | null; cantidad: number }[],
): Map<string, number> {
  const porPlato = new Map<string, number>();
  for (const i of items) {
    if (!i.platoId) continue;
    porPlato.set(i.platoId, (porPlato.get(i.platoId) ?? 0) + i.cantidad);
  }
  return porPlato;
}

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
      `SELECT id, nombre, precio_usd AS "precioUsd", moneda, disponible,
              stock_cantidad AS "stockCantidad"
         FROM platos WHERE id = ANY($1::uuid[])`,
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
    huellaIdempotencia?: string,
  ): Promise<string | null> {
    /* Idempotencia con huella: reintentar con la misma clave y el mismo
       payload devuelve el pedido ya creado; la misma clave con otro
       payload es 409, no una venta descartada en silencio. */
    const rescatar = async (): Promise<string | null> => {
      const previo = await this.porClaveIdempotencia(
        tomadoPorId,
        claveIdempotencia!,
      );
      if (!previo) return null;
      if (
        previo.huella &&
        huellaIdempotencia &&
        previo.huella !== huellaIdempotencia
      )
        throw new ConflictError(
          'La clave de idempotencia ya se usó para un pedido distinto',
          { pedidoId: previo.id },
        );
      return previo.id;
    };
    if (claveIdempotencia) {
      const previo = await rescatar();
      if (previo) return previo;
    }
    try {
      return await this.insertar(
        pedido,
        tomadoPorId,
        claveIdempotencia,
        huellaIdempotencia,
      );
    } catch (e) {
      /* Dos envíos simultáneos con la misma clave: el índice único deja
         pasar uno; el otro rescata el pedido del ganador (o 409 si su
         payload era distinto). */
      if (claveIdempotencia && esViolacionUnica(e)) {
        const previo = await rescatar();
        if (previo) return previo;
      }
      throw e;
    }
  }

  async porClaveIdempotencia(
    tomadoPorId: string,
    clave: string,
  ): Promise<{ id: string; huella: string | null } | null> {
    const r = await one<{ id: string; huella: string | null }>(
      this.db,
      `SELECT id, clave_idempotencia_huella AS huella FROM pedidos
        WHERE tomado_por_id = $1 AND clave_idempotencia = $2`,
      [tomadoPorId, clave],
    );
    return r ?? null;
  }

  private insertar(
    pedido: PedidoNuevo,
    tomadoPorId: string,
    claveIdempotencia?: string,
    huellaIdempotencia?: string,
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
        `INSERT INTO pedidos (jornada_id, numero_dia, tipo, referencia, nota_general, tomado_por_id, total_usd, total_bs, tasa_bcv, clave_idempotencia, clave_idempotencia_huella)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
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
          huellaIdempotencia ?? null,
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
      /* Descuento de stock en la misma transacción: si no alcanza, 409 y
         no queda pedido ni correlativo consumido. Con clave de
         idempotencia el reintento devuelve el previo sin volver a
         descontar (ver crear()). */
      const deltas = new Map(
        [...cantidadesPorPlato(items)].map(([platoId, cantidad]) => [
          platoId,
          -cantidad,
        ]),
      );
      await aplicarStock(m, creado!.id, tomadoPorId, 'venta', deltas);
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

  anular(
    id: string,
    usuarioId: string,
    motivo: string,
    permitirPagado: boolean,
  ): Promise<boolean> {
    return this.db.transaction(async (m) => {
      if (!(await bloquearJornadaDelPedido(m, id))) return false;
      /* FOR UPDATE: dos anulaciones simultáneas se serializan y la segunda
         ve «anulado» — el stock se devuelve una sola vez. */
      const pedido = await one<{ estado: EstadoPedido }>(
        m,
        'SELECT estado FROM pedidos WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (
        !pedido ||
        pedido.estado === 'anulado' ||
        (!permitirPagado && pedido.estado === 'pagado')
      )
        return false;
      const items = await rows<{ platoId: string | null; cantidad: number }>(
        m,
        'SELECT plato_id AS "platoId", cantidad FROM pedido_items WHERE pedido_id = $1',
        [id],
      );
      await aplicarStock(
        m,
        id,
        usuarioId,
        'anulacion',
        cantidadesPorPlato(items),
      );
      await m.query(
        `UPDATE pedidos SET estado = 'anulado', anulado_el = now(),
                anulado_por_id = $2, motivo_anulacion = $3
          WHERE id = $1`,
        [id, usuarioId, motivo],
      );
      return true;
    });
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
      if (!(await bloquearJornadaDelPedido(m, id))) return false;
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
                precio, precio_usd AS "precioUsd", precio_bs AS "precioBs", cantidad
           FROM pedido_items WHERE pedido_id = $1`,
        [id],
      );
      const p = editar(
        pedido.estado,
        actuales,
        pedido.tasaBcv,
        pedido.tomadoPorId,
      );
      /* Stock por la diferencia neta por plato: subir la cantidad
         descuenta, bajarla o quitar la línea devuelve, y un plato que
         entra nuevo descuenta entero. Si no alcanza, 409 y la edición
         completa se revierte. */
      const antes = cantidadesPorPlato(actuales);
      const despues = cantidadesPorPlato(p.items);
      const deltas = new Map<string, number>();
      for (const platoId of new Set([...antes.keys(), ...despues.keys()]))
        deltas.set(
          platoId,
          (antes.get(platoId) ?? 0) - (despues.get(platoId) ?? 0),
        );
      await aplicarStock(m, id, usuarioId, 'edicion', deltas);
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
