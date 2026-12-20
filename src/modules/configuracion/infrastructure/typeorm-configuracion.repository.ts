import { Injectable } from '@nestjs/common';
import { DataSource, type Repository } from 'typeorm';
import { definidos } from '../../../shared/domain/objects';
import { one, rows } from '../../../shared/infrastructure/typeorm/sql';
import { ConfiguracionRepository } from '../application/configuracion.repository';
import type {
  Cartelera,
  ConfigNegocio,
  PlatoTv,
  ResultadoLimpieza,
  ResultadoReinicio,
} from '../domain/configuracion';
import { ConfiguracionEntity } from './configuracion.entity';

const FILA = { id: true };

const aNegocio = (c: ConfiguracionEntity): ConfigNegocio => ({
  nombreNegocio: c.nombreNegocio,
  datosTicket: c.datosTicket,
  ticketAnchoMm: c.ticketAnchoMm,
  zonaHoraria: c.zonaHoraria,
});

@Injectable()
export class TypeormConfiguracionRepository extends ConfiguracionRepository {
  private readonly config: Repository<ConfiguracionEntity>;

  constructor(private readonly db: DataSource) {
    super();
    this.config = db.getRepository(ConfiguracionEntity);
  }

  async negocio(): Promise<ConfigNegocio> {
    return aNegocio(await this.config.findOneByOrFail(FILA));
  }

  async actualizarNegocio(
    cambios: Partial<Omit<ConfigNegocio, 'zonaHoraria'>>,
  ): Promise<ConfigNegocio> {
    const valores = definidos(cambios);
    if (Object.keys(valores).length > 0)
      await this.config.update(FILA, valores);
    return this.negocio();
  }

  async cartelera(): Promise<Cartelera> {
    const [c, secciones] = await Promise.all([
      this.config.findOneByOrFail(FILA),
      rows<{ id: string; titulo: string; platoIds: string[] }>(
        this.db,
        `SELECT s.id, s.titulo,
                coalesce(array_agg(sp.plato_id ORDER BY sp.orden) FILTER (WHERE sp.plato_id IS NOT NULL), '{}') AS "platoIds"
           FROM cartelera_secciones s
           LEFT JOIN cartelera_seccion_platos sp ON sp.seccion_id = s.id
          GROUP BY s.id ORDER BY s.orden, s.titulo`,
      ),
    ]);
    return {
      tvActiva: c.tvActiva,
      plantilla: c.plantilla,
      titulo: c.titulo,
      mostrarPrecios: c.mostrarPrecios,
      incluirPedidosListos: c.incluirPedidosListos,
      segundosPorPantalla: c.segundosPorPantalla,
      secciones,
    };
  }

  guardarCartelera(c: Cartelera, platosEnTv: string[]): Promise<void> {
    return this.db.transaction(async (m) => {
      await m.update(ConfiguracionEntity, FILA, {
        tvActiva: c.tvActiva,
        plantilla: c.plantilla,
        titulo: c.titulo,
        mostrarPrecios: c.mostrarPrecios,
        incluirPedidosListos: c.incluirPedidosListos,
        segundosPorPantalla: c.segundosPorPantalla,
      });
      await m.query('DELETE FROM cartelera_secciones'); // CASCADE borra sus platos
      for (const [i, s] of c.secciones.entries()) {
        const sec = await one<{ id: string }>(
          m,
          'INSERT INTO cartelera_secciones (titulo, orden) VALUES ($1, $2) RETURNING id',
          [s.titulo, i + 1],
        );
        await m.query(
          `INSERT INTO cartelera_seccion_platos (seccion_id, plato_id, orden)
           SELECT $1, t.plato_id, t.orden FROM unnest($2::uuid[]) WITH ORDINALITY AS t(plato_id, orden)`,
          [sec!.id, s.platoIds],
        );
      }
      await m.query(
        `UPDATE platos SET en_tv = (id = ANY($1::uuid[]))
          WHERE en_tv IS DISTINCT FROM (id = ANY($1::uuid[]))`,
        [platosEnTv],
      );
    });
  }

  seccionesConPlatos(): Promise<
    { id: string; titulo: string; platos: PlatoTv[] }[]
  > {
    return rows(
      this.db,
      `SELECT s.id, s.titulo,
              coalesce(json_agg(json_build_object('id', p.id, 'nombre', p.nombre, 'precio', p.precio_usd, 'moneda', p.moneda, 'precioUsd', p.precio_usd,
                                                  'fotoUrl', p.foto_url, 'disponible', p.disponible)
                                ORDER BY sp.orden) FILTER (WHERE p.id IS NOT NULL), '[]') AS platos
         FROM cartelera_secciones s
         LEFT JOIN cartelera_seccion_platos sp ON sp.seccion_id = s.id
         LEFT JOIN platos p ON p.id = sp.plato_id
        GROUP BY s.id ORDER BY s.orden, s.titulo`,
    );
  }

  async tasaVigente(): Promise<number | null> {
    return (
      (
        await one<{ tasa: number }>(
          this.db,
          'SELECT tasa FROM tasa_historial ORDER BY creado_el DESC LIMIT 1',
        )
      )?.tasa ?? null
    );
  }

  pedidosVivos(): Promise<
    { numeroDia: number; estado: 'cocina' | 'cobrar' }[]
  > {
    return rows(
      this.db,
      `SELECT numero_dia AS "numeroDia", estado FROM pedidos
        WHERE estado IN ('cocina','cobrar') ORDER BY creado_el`,
    );
  }
  async reiniciarDatosPrueba(): Promise<ResultadoReinicio> {
    return this.db.transaction(async (tx) => {
      const contar = async (tabla: string): Promise<number> => {
        const fila = await one<{ n: number }>(
          tx,
          `select count(*)::int as n from ${tabla}`,
        );
        return fila?.n ?? 0;
      };
      const resultado: ResultadoReinicio = {
        pagos: await contar('pagos'),
        pedidos: await contar('pedidos'),
        jornadas: await contar('jornadas'),
        platos: await contar('platos'),
      };
      /* TRUNCATE y no DELETE: los triggers de inmutabilidad
         (trg_pagos_inmutables, trg_jornada_cerrada_inmutable) bloquean el
         DELETE fila a fila, pero no disparan en TRUNCATE. El CASCADE solo
         alcanza pedido_items y cartelera_items; categorías no se tocan. */
      await tx.query('truncate pagos, pedidos, jornadas, platos cascade');
      /* Sin jornada abierta no se puede vender: el reinicio deja la n.º 1
         abierta, igual que el seed de una instalación nueva. */
      await tx.query('insert into jornadas (numero) values (1)');
      return resultado;
    });
  }

  private async conteos(tx: {
    query: (q: string, p?: unknown[]) => Promise<unknown>;
  }): Promise<Record<string, number>> {
    const tablas = [
      'platos',
      'categorias',
      'pedidos',
      'pagos',
      'jornadas',
      'usuarios',
      'metodos_pago',
      'tasa_historial',
      'sesiones',
      'cartelera_secciones',
    ];
    const out: Record<string, number> = {};
    for (const t of tablas) {
      const r = (await tx.query(`select count(*)::int as n from ${t}`)) as {
        n: number;
      }[];
      out[t] = r[0]?.n ?? 0;
    }
    return out;
  }
  inventario(): Promise<Record<string, number>> {
    return this.conteos(this.db);
  }
  async respaldo(): Promise<Record<string, unknown>> {
    const q = async (sql: string): Promise<unknown> => this.db.query(sql);
    return {
      generadoEl: new Date().toISOString(),
      conteos: await this.inventario(),
      pedidos: await q('select * from pedidos order by creado_el'),
      pedidoItems: await q('select * from pedido_items'),
      pagos: await q('select * from pagos order by creado_el'),
      jornadas: await q('select * from jornadas order by numero'),
      usuarios: await q(
        'select id, username, nombre, rol_id, activo, creado_el from usuarios order by creado_el',
      ),
      metodosPago: await q('select * from metodos_pago'),
      tasaHistorial: await q('select * from tasa_historial order by creado_el'),
      platos: await q('select * from platos'),
      categorias: await q('select * from categorias'),
    };
  }
  async limpiarPruebas(usuarioId: string): Promise<ResultadoLimpieza> {
    return this.db.transaction(async (tx) => {
      const antes = await this.conteos(tx);
      // Ventas/pruebas fuera; platos y categorías NO se tocan.
      await tx.query('truncate pagos, pedidos, jornadas cascade');
      await tx.query('insert into jornadas (numero) values (1)');
      // Usuarios: solo admin (y quien ejecuta, si es ese admin).
      await tx.query(
        `delete from sesiones where usuario_id in (select id from usuarios where username <> 'admin' and id <> $1)`,
        [usuarioId],
      );
      // Tasa: conservar solo la vigente (sin tasa no se puede cobrar en Bs).
      // El trigger de inmutabilidad se apaga solo dentro de esta transacción;
      // si no hay permiso, todo revierte y no se borra nada a medias.
      await tx.query(
        'alter table tasa_historial disable trigger trg_tasa_historial_inmutable',
      );
      await tx.query(
        `delete from tasa_historial where id not in (select id from tasa_historial order by creado_el desc limit 1)`,
      );
      await tx.query(
        `update tasa_historial set cambiado_por_id = (select id from usuarios where username = 'admin' limit 1) where cambiado_por_id in (select id from usuarios where username <> 'admin' and id <> $1)`,
        [usuarioId],
      );
      await tx.query(
        'alter table tasa_historial enable trigger trg_tasa_historial_inmutable',
      );
      await tx.query(
        `delete from usuarios where username <> 'admin' and id <> $1`,
        [usuarioId],
      );
      const despues = await this.conteos(tx);
      return {
        antes,
        despues,
        conservados: [
          'platos',
          'categorias',
          'admin',
          'metodos_pago',
          'tasa vigente',
          'cartelera',
          'configuracion',
        ],
      };
    });
  }
}
