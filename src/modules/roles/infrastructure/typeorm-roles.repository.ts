import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import {
  offsetOf,
  type PageRequest,
  Paginated,
} from '../../../shared/domain/pagination';
import type { Permiso } from '../../../shared/domain/permiso';
import {
  bloquearInvarianteAdmin,
  contarAdministradoresActivos,
} from '../../../shared/infrastructure/typeorm/admin-invariant';
import { one, rows } from '../../../shared/infrastructure/typeorm/sql';
import {
  type PermisoInfo,
  RolesRepository,
  type RolesTx,
} from '../application/roles.repository';
import type { RolVista } from '../domain/rol';

const SELECT_VISTA = `
  SELECT r.id, r.nombre, r.es_sistema AS "esSistema", r.creado_el AS "creadoEl",
         coalesce((SELECT array_agg(rp.permiso_clave ORDER BY p.orden)
                     FROM rol_permisos rp JOIN permisos p ON p.clave = rp.permiso_clave
                    WHERE rp.rol_id = r.id), '{}') AS permisos,
         (SELECT count(*)::int FROM usuarios u WHERE u.rol_id = r.id) AS usuarios
    FROM roles r`;

class TypeormRolesTx implements RolesTx {
  constructor(private readonly m: EntityManager) {}

  async obtenerBloqueado(id: string): Promise<RolVista | null> {
    return (
      (await one<RolVista>(
        this.m,
        `${SELECT_VISTA} WHERE r.id = $1 FOR UPDATE OF r`,
        [id],
      )) ?? null
    );
  }

  async crear(nombre: string, permisos: Permiso[]): Promise<string> {
    const r = await one<{ id: string }>(
      this.m,
      'INSERT INTO roles (nombre) VALUES ($1) RETURNING id',
      [nombre],
    );
    await this.insertarPermisos(r!.id, permisos);
    return r!.id;
  }

  async renombrar(id: string, nombre: string): Promise<void> {
    await this.m.query('UPDATE roles SET nombre = $2 WHERE id = $1', [
      id,
      nombre,
    ]);
  }

  async reemplazarPermisos(id: string, permisos: Permiso[]): Promise<void> {
    await this.m.query('DELETE FROM rol_permisos WHERE rol_id = $1', [id]);
    await this.insertarPermisos(id, permisos);
  }

  async borrar(id: string): Promise<void> {
    await this.m.query('DELETE FROM roles WHERE id = $1', [id]);
  }

  contarAdministradoresActivos(): Promise<number> {
    return contarAdministradoresActivos(this.m);
  }

  private async insertarPermisos(
    rolId: string,
    permisos: Permiso[],
  ): Promise<void> {
    if (permisos.length === 0) return;
    await this.m.query(
      'INSERT INTO rol_permisos (rol_id, permiso_clave) SELECT $1, unnest($2::text[])',
      [rolId, permisos],
    );
  }
}

@Injectable()
export class TypeormRolesRepository extends RolesRepository {
  constructor(private readonly db: DataSource) {
    super();
  }

  async listar(page: PageRequest): Promise<Paginated<RolVista>> {
    const [items, total] = await Promise.all([
      rows<RolVista>(
        this.db,
        `${SELECT_VISTA} ORDER BY r.es_sistema DESC, r.nombre LIMIT $1 OFFSET $2`,
        [page.limit, offsetOf(page)],
      ),
      one<{ n: number }>(this.db, 'SELECT count(*)::int AS n FROM roles'),
    ]);
    return Paginated.of(items, total?.n ?? 0, page);
  }

  async obtener(id: string): Promise<RolVista | null> {
    return (
      (await one<RolVista>(this.db, `${SELECT_VISTA} WHERE r.id = $1`, [id])) ??
      null
    );
  }

  catalogoPermisos(): Promise<PermisoInfo[]> {
    return rows<PermisoInfo>(
      this.db,
      'SELECT clave, etiqueta, corto, orden FROM permisos ORDER BY orden',
    );
  }

  transaccion<T>(fn: (tx: RolesTx) => Promise<T>): Promise<T> {
    return this.db.transaction(async (m) => {
      await bloquearInvarianteAdmin(m);
      return fn(new TypeormRolesTx(m));
    });
  }
}
