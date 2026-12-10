import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { Permiso } from '../../../shared/domain/permiso';
import { one } from '../../../shared/infrastructure/typeorm/sql';
import {
  AuthRepository,
  type Credenciales,
  type NuevaSesion,
  type Perfil,
  type ResultadoAcceso,
} from '../application/ports';

@Injectable()
export class TypeormAuthRepository extends AuthRepository {
  constructor(private readonly db: DataSource) {
    super();
  }

  async buscarCredenciales(username: string): Promise<Credenciales | null> {
    const r = await one<Credenciales>(
      this.db,
      `SELECT id, password_hash AS "passwordHash", activo FROM usuarios WHERE username = $1`,
      [username],
    );
    return r ?? null;
  }

  async crearSesion(s: NuevaSesion): Promise<string> {
    const r = await one<{ id: string }>(
      this.db,
      `INSERT INTO sesiones (usuario_id, ip, user_agent, refresh_token_hash, expira_el)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [s.usuarioId, s.ip, s.userAgent, s.refreshTokenHash, s.expiraEl],
    );
    return r!.id;
  }

  async rotarSesion(
    sesionId: string,
    hashViejo: string,
    hashNuevo: string,
  ): Promise<string | null> {
    const r = await one<{ usuarioId: string }>(
      this.db,
      `UPDATE sesiones s SET refresh_token_hash = $3, ultimo_uso_el = now()
        WHERE s.id = $1 AND s.refresh_token_hash = $2
          AND s.revocada_el IS NULL AND s.expira_el > now()
          AND EXISTS (SELECT 1 FROM usuarios u WHERE u.id = s.usuario_id AND u.activo)
       RETURNING s.usuario_id AS "usuarioId"`,
      [sesionId, hashViejo, hashNuevo],
    );
    return r?.usuarioId ?? null;
  }

  async revocarPorReuso(
    sesionId: string,
    hashPresentado: string,
  ): Promise<void> {
    await this.db.query(
      `UPDATE sesiones SET revocada_el = now()
        WHERE id = $1 AND revocada_el IS NULL AND refresh_token_hash <> $2`,
      [sesionId, hashPresentado],
    );
  }

  async revocarSesion(sesionId: string, usuarioId: string): Promise<void> {
    await this.db.query(
      `UPDATE sesiones SET revocada_el = now()
        WHERE id = $1 AND usuario_id = $2 AND revocada_el IS NULL`,
      [sesionId, usuarioId],
    );
  }

  async perfil(usuarioId: string): Promise<Perfil | null> {
    const r = await one<Perfil>(
      this.db,
      `SELECT u.id, u.username, u.nombre,
              json_build_object('id', r.id, 'nombre', r.nombre) AS rol,
              coalesce(array_agg(p.clave ORDER BY p.orden) FILTER (WHERE p.clave IS NOT NULL), '{}') AS permisos
         FROM usuarios u
         JOIN roles r ON r.id = u.rol_id
         LEFT JOIN rol_permisos rp ON rp.rol_id = r.id
         LEFT JOIN permisos p ON p.clave = rp.permiso_clave
        WHERE u.id = $1
        GROUP BY u.id, r.id`,
      [usuarioId],
    );
    return r ?? null;
  }

  /* Consulta del Guard (data-model.md), ampliada para validar también la sesión:
     un logout o una desactivación surten efecto en el siguiente request. */
  async verificarAcceso(
    usuarioId: string,
    sesionId: string,
    permisos: readonly Permiso[],
  ): Promise<ResultadoAcceso> {
    const r = await one<{ permitido: boolean }>(
      this.db,
      `SELECT EXISTS (
                SELECT 1 FROM rol_permisos rp
                 WHERE rp.rol_id = u.rol_id AND rp.permiso_clave = ANY($3::text[])
              ) AS permitido
         FROM usuarios u
         JOIN sesiones s ON s.usuario_id = u.id
        WHERE u.id = $1 AND s.id = $2 AND u.activo AND s.revocada_el IS NULL`,
      [usuarioId, sesionId, permisos],
    );
    if (!r) return 'sin-sesion';
    return permisos.length === 0 || r.permitido ? 'permitido' : 'sin-permiso';
  }
}
