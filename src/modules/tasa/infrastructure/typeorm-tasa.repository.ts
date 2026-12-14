import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  offsetOf,
  type PageRequest,
  Paginated,
} from '../../../shared/domain/pagination';
import { one, rows } from '../../../shared/infrastructure/typeorm/sql';
import { TasaRepository } from '../application/tasa.repository';
import type { OrigenTasa, TasaHistorialVista, TasaVista } from '../domain/tasa';

const COLUMNAS = `
  t.id, t.numero, t.tasa, t.origen, t.creado_el AS "creadoEl",
  CASE WHEN u.id IS NULL THEN NULL ELSE json_build_object('id', u.id, 'nombre', u.nombre) END AS "cambiadoPor"`;

@Injectable()
export class TypeormTasaRepository extends TasaRepository {
  constructor(private readonly db: DataSource) {
    super();
  }

  async vigente(): Promise<TasaVista | null> {
    const r = await one<TasaVista>(
      this.db,
      `SELECT ${COLUMNAS} FROM tasa_historial t LEFT JOIN usuarios u ON u.id = t.cambiado_por_id
        ORDER BY t.creado_el DESC LIMIT 1`,
    );
    return r ?? null;
  }

  async registrar(
    tasa: number,
    origen: Exclude<OrigenTasa, 'semilla'>,
    usuarioId: string | null,
  ): Promise<TasaVista> {
    const r = await one<{ id: string }>(
      this.db,
      'INSERT INTO tasa_historial (tasa, origen, cambiado_por_id) VALUES ($1, $2, $3) RETURNING id',
      [tasa, origen, usuarioId],
    );
    return (await one<TasaVista>(
      this.db,
      `SELECT ${COLUMNAS} FROM tasa_historial t LEFT JOIN usuarios u ON u.id = t.cambiado_por_id WHERE t.id = $1`,
      [r!.id],
    ))!;
  }

  /* «Tasa anterior → nueva» con lag() sobre todo el historial, luego se pagina. */
  async historial(page: PageRequest): Promise<Paginated<TasaHistorialVista>> {
    const [items, total] = await Promise.all([
      rows<TasaHistorialVista>(
        this.db,
        `SELECT * FROM (
           SELECT ${COLUMNAS}, lag(t.tasa) OVER (ORDER BY t.creado_el) AS "tasaAnterior"
             FROM tasa_historial t LEFT JOIN usuarios u ON u.id = t.cambiado_por_id
         ) h ORDER BY h."creadoEl" DESC LIMIT $1 OFFSET $2`,
        [page.limit, offsetOf(page)],
      ),
      one<{ n: number }>(
        this.db,
        'SELECT count(*)::int AS n FROM tasa_historial',
      ),
    ]);
    return Paginated.of(items, total?.n ?? 0, page);
  }
}
