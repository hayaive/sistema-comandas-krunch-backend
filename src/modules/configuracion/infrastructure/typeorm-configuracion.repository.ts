import { Injectable } from '@nestjs/common';
import { DataSource, type Repository } from 'typeorm';
import { definidos } from '../../../shared/domain/objects';
import { one, rows } from '../../../shared/infrastructure/typeorm/sql';
import { ConfiguracionRepository } from '../application/configuracion.repository';
import {
  type Cartelera,
  type ConfigNegocio,
  normalizarPerfiles,
  type PlatoTv,
  type InventarioSistema,
  type ResultadoLimpieza,
  type ResultadoReinicio,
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
    const raiz = {
      plantilla: c.plantilla,
      titulo: c.titulo,
      mostrarPrecios: c.mostrarPrecios,
      incluirPedidosListos: c.incluirPedidosListos,
      segundosPorPantalla: c.segundosPorPantalla,
    };
    return {
      tvActiva: c.tvActiva,
      ...raiz,
      /* tv1 espeja la raíz; tv2 sale del jsonb (o nace «menu» si falta). */
      perfiles: normalizarPerfiles(c.perfiles, raiz),
      secciones,
    };
  }

  guardarCartelera(c: Cartelera, platosEnTv: string[]): Promise<void> {
    return this.db.transaction(async (m) => {
      await m.update(ConfiguracionEntity, FILA, {
        tvActiva: c.tvActiva,
        /* Raíz = espejo de tv1 para clientes anteriores a los perfiles. */
        plantilla: c.plantilla,
        titulo: c.titulo,
        mostrarPrecios: c.mostrarPrecios,
        incluirPedidosListos: c.incluirPedidosListos,
        segundosPorPantalla: c.segundosPorPantalla,
        /* seleccionExplicita distingue [] («ninguna», guardado nuevo) del
           [] legado que significaba «todas» (ver normalizarPerfiles). */
        perfiles: c.perfiles.map((p) => ({
          ...p,
          seleccionExplicita: p.seccionIds !== null,
        })),
      });
      await m.query('DELETE FROM cartelera_secciones'); // CASCADE borra sus platos
      const idsVistos = new Set<string>();
      for (const [i, s] of c.secciones.entries()) {
        /* Id estable: si la sección ya existía, conserva su id para que la
           selección de secciones por perfil TV no se pierda al guardar. */
        const idEstable =
          s.id &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            s.id,
          ) &&
          !idsVistos.has(s.id)
            ? s.id
            : null;
        if (idEstable) idsVistos.add(idEstable);
        const sec = await one<{ id: string }>(
          m,
          idEstable
            ? 'INSERT INTO cartelera_secciones (id, titulo, orden) VALUES ($1, $2, $3) RETURNING id'
            : 'INSERT INTO cartelera_secciones (titulo, orden) VALUES ($1, $2) RETURNING id',
          idEstable ? [idEstable, s.titulo, i + 1] : [s.titulo, i + 1],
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
                                                  'fotoUrl', p.foto_url,
                                                  /* Stock 0 = agotado en la TV aunque el interruptor manual esté encendido. */
                                                  'disponible', p.disponible AND (p.stock_cantidad IS NULL OR p.stock_cantidad > 0),
                                                  'stockCantidad', p.stock_cantidad,
                                                  'agotadoPorStock', p.stock_cantidad IS NOT NULL AND p.stock_cantidad = 0)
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

  async inventario(): Promise<InventarioSistema> {
    const fila = await one<InventarioSistema>(
      this.db,
      `SELECT
      (SELECT count(*)::int FROM platos) AS platos,
      (SELECT count(*)::int FROM categorias) AS categorias,
      (SELECT count(*)::int FROM pedidos) AS pedidos,
      (SELECT count(*)::int FROM pagos) AS pagos,
      (SELECT count(*)::int FROM jornadas) AS jornadas,
      (SELECT count(*)::int FROM usuarios) AS usuarios,
      (SELECT count(*)::int FROM sesiones) AS sesiones,
      (SELECT count(*)::int FROM metodos_pago) AS "metodosPago",
      (SELECT count(*)::int FROM tasa_historial) AS tasas,
      (SELECT count(*)::int FROM stock_movimientos) AS "stockMovimientos"`,
    );
    return fila!;
  }

  async respaldo(): Promise<Record<string, unknown>> {
    const tablas = [
      'categorias',
      'platos',
      'metodos_pago',
      'tasa_historial',
      'jornadas',
      'pedidos',
      'pedido_items',
      'pagos',
      'configuracion',
      'cartelera_secciones',
      'cartelera_seccion_platos',
      'stock_movimientos',
    ];
    const datos: Record<string, unknown> = {
      generadoEl: new Date().toISOString(),
      inventario: await this.inventario(),
    };
    for (const t of tablas)
      datos[t] = (
        await rows<{ fila: unknown }>(
          this.db,
          `SELECT to_jsonb(x) AS fila FROM ${t} x`,
        )
      ).map((x) => x.fila);
    datos.usuarios = await rows(
      this.db,
      `SELECT id, username, nombre, rol_id AS "rolId", activo, creado_el AS "creadoEl" FROM usuarios`,
    );
    datos.plato_fotos = await rows(
      this.db,
      `SELECT plato_id AS "platoId", tipo, octet_length(datos) AS bytes, actualizado_el AS "actualizadoEl" FROM plato_fotos`,
    );
    return datos;
  }

  limpiarPruebas(): Promise<ResultadoLimpieza> {
    return this.db.transaction(async (tx) => {
      const contar = async (tabla: string, where = ''): Promise<number> =>
        (
          await one<{ n: number }>(
            tx,
            `SELECT count(*)::int AS n FROM ${tabla} ${where}`,
          )
        )?.n ?? 0;
      const admin = await one<{ username: string }>(
        tx,
        `SELECT username FROM usuarios WHERE username='admin'`,
      );
      if (!admin)
        throw new Error('No existe el usuario admin; limpieza abortada');
      const r: ResultadoLimpieza = {
        pedidos: await contar('pedidos'),
        pagos: await contar('pagos'),
        jornadas: await contar('jornadas'),
        usuarios: await contar('usuarios', `WHERE username <> 'admin'`),
        sesiones: await contar('sesiones'),
        tasas: Math.max(0, (await contar('tasa_historial')) - 1),
        conservados: {
          platos: await contar('platos'),
          categorias: await contar('categorias'),
          admin: admin.username,
        },
      };
      const tasa = await one<{ tasa: number; creadoEl: Date }>(
        tx,
        `SELECT tasa, origen, creado_el AS "creadoEl" FROM tasa_historial ORDER BY creado_el DESC LIMIT 1`,
      );
      /* OJO: el CASCADE también trunca stock_movimientos (FK a pedidos),
         pero los platos se conservan con su stock_cantidad: sin resembrar,
         el saldo quedaba sin historial que lo explique. Se deja un
         movimiento por plato con control con el saldo conservado. */
      await tx.query('TRUNCATE pagos, pedidos, jornadas CASCADE');
      await tx.query(
        `INSERT INTO stock_movimientos (plato_id, delta, saldo_resultante, motivo)
         SELECT id, stock_cantidad, stock_cantidad,
                'limpieza de pruebas: saldo conservado'
           FROM platos WHERE stock_cantidad IS NOT NULL`,
      );
      await tx.query('DELETE FROM sesiones');
      await tx.query('TRUNCATE tasa_historial');
      if (tasa)
        await tx.query(
          `INSERT INTO tasa_historial (tasa, origen, cambiado_por_id, creado_el) VALUES ($1,'semilla',NULL,$2)`,
          [tasa.tasa, tasa.creadoEl],
        );
      await tx.query(`DELETE FROM usuarios WHERE username <> 'admin'`);
      await tx.query('INSERT INTO jornadas (numero) VALUES (1)');
      return r;
    });
  }
}
