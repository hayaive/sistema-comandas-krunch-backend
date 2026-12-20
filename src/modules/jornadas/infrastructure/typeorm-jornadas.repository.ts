import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import {
  offsetOf,
  type PageRequest,
  Paginated,
} from '../../../shared/domain/pagination';
import { one, rows } from '../../../shared/infrastructure/typeorm/sql';
import {
  type CierreTx,
  type JornadaActual,
  JornadasRepository,
} from '../application/jornadas.repository';
import {
  type CierreVista,
  type Moneda,
  type PagoCobrado,
  type ResumenCierre,
  ticketPromedio,
} from '../domain/cierre';

/** Forma del jsonb `desglose_metodos` en la base (data-model.md). */
interface DesgloseGuardado {
  metodo: string;
  moneda: Moneda;
  cantidad: number;
  monto_usd: number;
  monto_bs: number;
}

type FilaCierre = Omit<CierreVista, 'desglose' | 'ticketPromedio'> & {
  desglose: DesgloseGuardado[];
};

const SELECT_CIERRE = `
  SELECT j.id, j.numero, j.abierta_el AS "abiertaEl", j.cerrada_el AS "cerradaEl",
         (j.cerrada_el AT TIME ZONE c.zona_horaria)::date::text AS fecha,
         json_build_object('id', u.id, 'nombre', u.nombre) AS "cerradaPor",
         j.total_usd AS "totalUsd", j.num_pedidos AS "numPedidos", j.desglose_metodos AS desglose
    FROM jornadas j
    JOIN usuarios u ON u.id = j.cerrada_por_id
   CROSS JOIN configuracion c
   WHERE j.cerrada_el IS NOT NULL`;

const aVista = (f: FilaCierre): CierreVista => ({
  ...f,
  ticketPromedio: ticketPromedio(f.totalUsd, f.numPedidos),
  desglose: f.desglose.map((d) => ({
    metodo: d.metodo,
    moneda: d.moneda,
    cantidad: d.cantidad,
    montoUsd: d.monto_usd,
    montoBs: d.monto_bs,
  })),
});

class TypeormCierreTx implements CierreTx {
  constructor(private readonly m: EntityManager) {}

  async bloquearJornadaAbierta(): Promise<{
    id: string;
    numero: number;
  } | null> {
    // FOR UPDATE choca con el FOR SHARE de los triggers de pedidos/pagos: ningún
    // cobro ni cambio se cuela a mitad del cierre.
    const r = await one<{ id: string; numero: number }>(
      this.m,
      'SELECT id, numero FROM jornadas WHERE cerrada_el IS NULL FOR UPDATE',
    );
    return r ?? null;
  }

  async contarPendientes(jornadaId: string): Promise<number> {
    const r = await one<{ n: number }>(
      this.m,
      `SELECT count(*)::int AS n FROM pedidos WHERE jornada_id = $1 AND estado IN ('cocina','cobrar')`,
      [jornadaId],
    );
    return r?.n ?? 0;
  }

  async contarPedidos(jornadaId: string): Promise<number> {
    const r = await one<{ n: number }>(
      this.m,
      'SELECT count(*)::int AS n FROM pedidos WHERE jornada_id = $1',
      [jornadaId],
    );
    return r?.n ?? 0;
  }

  async ultimoCierre(): Promise<{ id: string; cerradaEl: Date } | null> {
    const r = await one<{ id: string; cerradaEl: Date }>(
      this.m,
      `SELECT id, cerrada_el AS "cerradaEl" FROM jornadas
        WHERE cerrada_el IS NOT NULL ORDER BY numero DESC LIMIT 1`,
    );
    return r ?? null;
  }

  pagosCobrados(jornadaId: string): Promise<PagoCobrado[]> {
    return rows<PagoCobrado>(
      this.m,
      `SELECT pg.pedido_id AS "pedidoId", m.nombre AS metodo, m.moneda, pg.monto_usd AS "montoUsd", pg.monto_bs AS "montoBs",
              pg.vuelto_usd AS "vueltoUsd", pg.vuelto_bs AS "vueltoBs"
         FROM pagos pg
         JOIN pedidos pe ON pe.id = pg.pedido_id
         JOIN metodos_pago m ON m.id = pg.metodo_id
        WHERE pe.jornada_id = $1 AND pe.estado = 'pagado'`,
      [jornadaId],
    );
  }

  async cerrar(
    jornadaId: string,
    usuarioId: string,
    r: ResumenCierre,
  ): Promise<void> {
    const desglose: DesgloseGuardado[] = r.desglose.map((d) => ({
      metodo: d.metodo,
      moneda: d.moneda,
      cantidad: d.cantidad,
      monto_usd: d.montoUsd,
      monto_bs: d.montoBs,
    }));
    await this.m.query(
      `UPDATE jornadas
          SET cerrada_el = now(), cerrada_por_id = $2, total_usd = $3, num_pedidos = $4,
              desglose_metodos = $5::jsonb
        WHERE id = $1`,
      [
        jornadaId,
        usuarioId,
        r.totalUsd,
        r.numPedidos,
        JSON.stringify(desglose),
      ],
    );
  }

  async abrir(numero: number): Promise<void> {
    await this.m.query('INSERT INTO jornadas (numero) VALUES ($1)', [numero]);
  }
}

@Injectable()
export class TypeormJornadasRepository extends JornadasRepository {
  constructor(private readonly db: DataSource) {
    super();
  }

  transaccionCierre<T>(fn: (tx: CierreTx) => Promise<T>): Promise<T> {
    return this.db.transaction((m) => fn(new TypeormCierreTx(m)));
  }

  async actual(): Promise<JornadaActual | null> {
    const r = await one<JornadaActual>(
      this.db,
      `SELECT j.id, j.numero, j.abierta_el AS "abiertaEl", j.ultimo_numero AS "ultimoNumero",
              coalesce((SELECT json_agg(json_build_object('estado', x.estado, 'cantidad', x.n, 'totalUsd', x.total)
                                        ORDER BY x.estado)
                          FROM (SELECT estado, count(*)::int AS n, sum(total_usd) AS total
                                  FROM pedidos WHERE jornada_id = j.id GROUP BY estado) x), '[]') AS "porEstado"
         FROM jornadas j
        WHERE j.cerrada_el IS NULL`,
    );
    return r ?? null;
  }

  async obtenerCierre(id: string): Promise<CierreVista | null> {
    const f = await one<FilaCierre>(this.db, `${SELECT_CIERRE} AND j.id = $1`, [
      id,
    ]);
    return f ? aVista(f) : null;
  }

  async cierres(page: PageRequest): Promise<Paginated<CierreVista>> {
    const [filas, total] = await Promise.all([
      rows<FilaCierre>(
        this.db,
        `${SELECT_CIERRE} ORDER BY j.numero DESC LIMIT $1 OFFSET $2`,
        [page.limit, offsetOf(page)],
      ),
      one<{ n: number }>(
        this.db,
        'SELECT count(*)::int AS n FROM jornadas WHERE cerrada_el IS NOT NULL',
      ),
    ]);
    return Paginated.of(filas.map(aVista), total?.n ?? 0, page);
  }
}
