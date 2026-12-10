import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { one, rows } from '../../../shared/infrastructure/typeorm/sql';
import { SesionesRepository } from '../application/sesiones.repository';
import type { SesionVista } from '../domain/sesion';

@Injectable()
export class TypeormSesionesRepository extends SesionesRepository {
  constructor(private readonly db: DataSource) {
    super();
  }

  async existeUsuario(usuarioId: string): Promise<boolean> {
    return !!(await one(this.db, 'SELECT 1 FROM usuarios WHERE id = $1', [
      usuarioId,
    ]));
  }

  async ultima(usuarioId: string): Promise<SesionVista | null> {
    const r = await one<SesionVista>(
      this.db,
      `SELECT creado_el AS "creadoEl", ip::text AS ip, user_agent AS "userAgent",
              ultimo_uso_el AS "ultimoUsoEl",
              (revocada_el IS NULL AND expira_el > now()) AS activa
         FROM sesiones WHERE usuario_id = $1
        ORDER BY creado_el DESC LIMIT 1`,
      [usuarioId],
    );
    return r ?? null;
  }

  async resolverRango(
    desde?: string,
    hasta?: string,
  ): Promise<{ desde: string; hasta: string }> {
    const r = await one<{ desde: string; hasta: string }>(
      this.db,
      `WITH h AS (
         SELECT coalesce($2::date, (now() AT TIME ZONE zona_horaria)::date) AS hasta FROM configuracion
       )
       SELECT coalesce($1::date, hasta - 29)::text AS desde, hasta::text AS hasta FROM h`,
      [desde ?? null, hasta ?? null],
    );
    return r!;
  }

  /* Sesiones por día en hora local; el filtro va sobre creado_el sin funciones
     para que use el índice (usuario_id, creado_el DESC). */
  contarPorDia(usuarioId: string, desde: string, hasta: string) {
    return rows<{ dia: string; sesiones: number }>(
      this.db,
      `SELECT (s.creado_el AT TIME ZONE c.zona_horaria)::date::text AS dia, count(*)::int AS sesiones
         FROM sesiones s CROSS JOIN configuracion c
        WHERE s.usuario_id = $1
          AND s.creado_el >= (($2::date)::timestamp AT TIME ZONE c.zona_horaria)
          AND s.creado_el <  ((($3::date) + 1)::timestamp AT TIME ZONE c.zona_horaria)
        GROUP BY 1 ORDER BY 1 DESC`,
      [usuarioId, desde, hasta],
    );
  }
}
