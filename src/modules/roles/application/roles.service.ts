import { Injectable } from '@nestjs/common';
import { NotFoundError } from '../../../shared/domain/errors';
import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import type { Permiso } from '../../../shared/domain/permiso';
import { asegurarAdministradorActivo } from '../../usuarios/domain/usuario';
import {
  type CambiosRol,
  quitaPermisoUsuarios,
  type RolVista,
  validarBorradoRol,
  validarCambioRol,
} from '../domain/rol';
import {
  type PermisoInfo,
  RolesRepository,
  type RolesTx,
} from './roles.repository';

const unicos = (permisos: Permiso[]): Permiso[] => [...new Set(permisos)];

@Injectable()
export class RolesService {
  constructor(private readonly repo: RolesRepository) {}

  listar(page: PageRequest): Promise<Paginated<RolVista>> {
    return this.repo.listar(page);
  }

  catalogoPermisos(): Promise<PermisoInfo[]> {
    return this.repo.catalogoPermisos();
  }

  async obtener(id: string): Promise<RolVista> {
    const rol = await this.repo.obtener(id);
    if (!rol) throw new NotFoundError('Rol no encontrado');
    return rol;
  }

  async crear(nombre: string, permisos: Permiso[]): Promise<RolVista> {
    const id = await this.repo.transaccion((tx) =>
      tx.crear(nombre, unicos(permisos)),
    );
    return this.obtener(id);
  }

  async actualizar(id: string, cambios: CambiosRol): Promise<RolVista> {
    const permisos = cambios.permisos && unicos(cambios.permisos);
    await this.repo.transaccion(async (tx) => {
      const rol = await this.exigir(tx, id);
      validarCambioRol(rol, { ...cambios, permisos });
      if (cambios.nombre !== undefined && cambios.nombre !== rol.nombre)
        await tx.renombrar(id, cambios.nombre);
      if (permisos) await tx.reemplazarPermisos(id, permisos);
      if (quitaPermisoUsuarios(rol.permisos, permisos)) {
        asegurarAdministradorActivo(await tx.contarAdministradoresActivos());
      }
    });
    return this.obtener(id);
  }

  async borrar(id: string): Promise<void> {
    await this.repo.transaccion(async (tx) => {
      validarBorradoRol(await this.exigir(tx, id));
      await tx.borrar(id);
    });
  }

  private async exigir(tx: RolesTx, id: string): Promise<RolVista> {
    const rol = await tx.obtenerBloqueado(id);
    if (!rol) throw new NotFoundError('Rol no encontrado');
    return rol;
  }
}
