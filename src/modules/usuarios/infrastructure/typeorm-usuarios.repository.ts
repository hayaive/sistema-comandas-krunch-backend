import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { definidos } from '../../../shared/domain/objects';
import {
  offsetOf,
  type PageRequest,
  Paginated,
} from '../../../shared/domain/pagination';
import {
  bloquearInvarianteAdmin,
  contarAdministradoresActivos,
} from '../../../shared/infrastructure/typeorm/admin-invariant';
import { one, rows } from '../../../shared/infrastructure/typeorm/sql';
import {
  type CambiosUsuario,
  type NuevoUsuario,
  UsuariosRepository,
  type UsuariosTx,
} from '../application/usuarios.repository';
import type { UsuarioVista } from '../domain/usuario';
import { UsuarioEntity } from './usuario.entity';

/* Última sesión por usuario con LEFT JOIN LATERAL (data-model.md): un Index Scan
   sobre sesiones (usuario_id, creado_el DESC) por cada usuario. */
const SELECT_VISTA = `
  SELECT u.id, u.username, u.nombre, u.activo, u.creado_el AS "creadoEl",
         json_build_object('id', r.id, 'nombre', r.nombre) AS rol,
         s.creado_el AS "ultimaSesion"
    FROM usuarios u
    JOIN roles r ON r.id = u.rol_id
    LEFT JOIN LATERAL (
      SELECT creado_el FROM sesiones WHERE usuario_id = u.id ORDER BY creado_el DESC LIMIT 1
    ) s ON true`;

class TypeormUsuariosTx implements UsuariosTx {
  constructor(private readonly m: EntityManager) {}

  async existeRol(rolId: string): Promise<boolean> {
    return !!(await one(this.m, 'SELECT 1 FROM roles WHERE id = $1', [rolId]));
  }

  async crear(u: NuevoUsuario): Promise<string> {
    const r = await this.m.insert(UsuarioEntity, u);
    return (r.identifiers[0] as { id: string }).id;
  }

  async actualizar(id: string, cambios: CambiosUsuario): Promise<boolean> {
    const valores = definidos(cambios);
    if (Object.keys(valores).length === 0)
      return this.m.existsBy(UsuarioEntity, { id });
    const r = await this.m.update(UsuarioEntity, { id }, valores);
    return (r.affected ?? 0) > 0;
  }

  async revocarSesiones(usuarioId: string): Promise<void> {
    await this.m.query(
      'UPDATE sesiones SET revocada_el = now() WHERE usuario_id = $1 AND revocada_el IS NULL',
      [usuarioId],
    );
  }

  async eliminar(id: string): Promise<'ok' | 'no-existe' | 'historial'> {
    const existe = await this.m.existsBy(UsuarioEntity, { id });
    if (!existe) return 'no-existe';
    const h = await one<{ n: string }>(
      this.m,
      `SELECT (
         (SELECT count(*) FROM pedidos WHERE tomado_por_id = $1 OR anulado_por_id = $1 OR editado_por_id = $1) +
         (SELECT count(*) FROM pagos WHERE cobrado_por_id = $1) +
         (SELECT count(*) FROM jornadas WHERE cerrada_por_id = $1) +
         (SELECT count(*) FROM tasa_historial WHERE cambiado_por_id = $1)
       )::text AS n`,
      [id],
    );
    if (Number(h?.n ?? 0) > 0) return 'historial';
    await this.m.query('DELETE FROM sesiones WHERE usuario_id = $1', [id]);
    await this.m.delete(UsuarioEntity, { id });
    return 'ok';
  }

  contarAdministradoresActivos(): Promise<number> {
    return contarAdministradoresActivos(this.m);
  }
}

@Injectable()
export class TypeormUsuariosRepository extends UsuariosRepository {
  constructor(private readonly db: DataSource) {
    super();
  }

  async listar(page: PageRequest): Promise<Paginated<UsuarioVista>> {
    const [items, total] = await Promise.all([
      rows<UsuarioVista>(
        this.db,
        `${SELECT_VISTA} ORDER BY u.nombre, u.username LIMIT $1 OFFSET $2`,
        [page.limit, offsetOf(page)],
      ),
      this.db.getRepository(UsuarioEntity).count(),
    ]);
    return Paginated.of(items, total, page);
  }

  async obtener(id: string): Promise<UsuarioVista | null> {
    return (
      (await one<UsuarioVista>(this.db, `${SELECT_VISTA} WHERE u.id = $1`, [
        id,
      ])) ?? null
    );
  }

  transaccion<T>(fn: (tx: UsuariosTx) => Promise<T>): Promise<T> {
    return this.db.transaction(async (m) => {
      await bloquearInvarianteAdmin(m);
      return fn(new TypeormUsuariosTx(m));
    });
  }
}
