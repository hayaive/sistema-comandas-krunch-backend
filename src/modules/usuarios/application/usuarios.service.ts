import { Injectable } from '@nestjs/common';
import {
  ConflictError,
  InvalidInputError,
  NotFoundError,
} from '../../../shared/domain/errors';
import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import { PasswordHasher } from '../../auth/application/ports';
import {
  asegurarAdministradorActivo,
  normalizarUsername,
  USERNAME_REGEX,
  type UsuarioVista,
} from '../domain/usuario';
import { UsuariosRepository, type UsuariosTx } from './usuarios.repository';

export interface CrearUsuario {
  username: string;
  nombre: string;
  password: string;
  rolId: string;
}

export interface ActualizarUsuario {
  nombre?: string;
  rolId?: string;
  activo?: boolean;
  password?: string;
}

@Injectable()
export class UsuariosService {
  constructor(
    private readonly repo: UsuariosRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  listar(page: PageRequest): Promise<Paginated<UsuarioVista>> {
    return this.repo.listar(page);
  }

  async obtener(id: string): Promise<UsuarioVista> {
    const usuario = await this.repo.obtener(id);
    if (!usuario) throw new NotFoundError('Usuario no encontrado');
    return usuario;
  }

  async crear(datos: CrearUsuario): Promise<UsuarioVista> {
    const username = normalizarUsername(datos.username);
    if (!USERNAME_REGEX.test(username)) {
      throw new InvalidInputError(
        'El usuario debe tener 3–32 caracteres: letras, números, punto, guion o guion bajo',
      );
    }
    const passwordHash = await this.hasher.hash(datos.password);
    const id = await this.repo.transaccion(async (tx) => {
      await this.exigirRol(tx, datos.rolId);
      return tx.crear({
        username,
        nombre: datos.nombre,
        passwordHash,
        rolId: datos.rolId,
      });
    });
    return this.obtener(id);
  }

  async actualizar(
    id: string,
    cambios: ActualizarUsuario,
  ): Promise<UsuarioVista> {
    const passwordHash = cambios.password
      ? await this.hasher.hash(cambios.password)
      : undefined;
    await this.repo.transaccion(async (tx) => {
      if (cambios.rolId) await this.exigirRol(tx, cambios.rolId);
      const existe = await tx.actualizar(id, {
        nombre: cambios.nombre,
        rolId: cambios.rolId,
        activo: cambios.activo,
        passwordHash,
      });
      if (!existe) throw new NotFoundError('Usuario no encontrado');
      // Desactivar o cambiar la contraseña cierra todas sus sesiones.
      if (cambios.activo === false || passwordHash)
        await tx.revocarSesiones(id);
      if (cambios.activo === false || cambios.rolId) {
        asegurarAdministradorActivo(await tx.contarAdministradoresActivos());
      }
    });
    return this.obtener(id);
  }

  async eliminar(id: string, solicitanteId: string): Promise<void> {
    if (id === solicitanteId)
      throw new ConflictError('No puedes eliminar tu propio usuario');
    await this.repo.transaccion(async (tx) => {
      const r = await tx.eliminar(id);
      if (r === 'no-existe') throw new NotFoundError('Usuario no encontrado');
      if (r === 'historial')
        throw new ConflictError(
          'Ese usuario ya firmó pedidos, cobros o cierres y forma parte del histórico: desactívalo en vez de eliminarlo',
        );
      asegurarAdministradorActivo(await tx.contarAdministradoresActivos());
    });
  }

  private async exigirRol(tx: UsuariosTx, rolId: string): Promise<void> {
    if (!(await tx.existeRol(rolId)))
      throw new NotFoundError('El rol no existe');
  }
}
