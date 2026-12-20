import {
  ConflictError,
  InvalidInputError,
  NotFoundError,
} from '../../../shared/domain/errors';
import type { PasswordHasher } from '../../auth/application/ports';
import { UsuariosService } from './usuarios.service';
import type { UsuariosRepository, UsuariosTx } from './usuarios.repository';

function setup(admins: number) {
  const tx: jest.Mocked<UsuariosTx> = {
    existeRol: jest.fn().mockResolvedValue(true),
    crear: jest.fn().mockResolvedValue('u2'),
    actualizar: jest.fn().mockResolvedValue(true),
    revocarSesiones: jest.fn(),
    eliminar: jest.fn().mockResolvedValue('ok'),
    contarAdministradoresActivos: jest.fn().mockResolvedValue(admins),
  };
  const repo = {
    listar: jest.fn(),
    obtener: jest.fn().mockResolvedValue({ id: 'u1' }),
    transaccion: jest.fn((fn: (t: UsuariosTx) => Promise<unknown>) => fn(tx)),
  } as unknown as UsuariosRepository;
  const hasher = {
    hash: jest.fn().mockResolvedValue('$argon2id$x'),
    verify: jest.fn(),
  } as PasswordHasher;
  return { tx, service: new UsuariosService(repo, hasher) };
}

describe('UsuariosService', () => {
  it('normaliza el username a minúsculas y rechaza formatos inválidos', async () => {
    const { service, tx } = setup(1);
    await service.crear({
      username: '  Maria.P ',
      nombre: 'María',
      password: '12345678',
      rolId: 'r1',
    });
    expect(tx.crear).toHaveBeenCalledWith(
      expect.objectContaining({
        username: 'maria.p',
        passwordHash: '$argon2id$x',
      }),
    );
    await expect(
      service.crear({
        username: 'con espacio',
        nombre: 'X',
        password: '12345678',
        rolId: 'r1',
      }),
    ).rejects.toBeInstanceOf(InvalidInputError);
  });

  it('desactivar revoca sus sesiones', async () => {
    const { service, tx } = setup(1);
    await service.actualizar('u1', { activo: false });
    expect(tx.revocarSesiones).toHaveBeenCalledWith('u1');
  });

  it('no deja el sistema sin un usuario activo con permiso «usuarios»', async () => {
    const { service } = setup(0);
    await expect(
      service.actualizar('u1', { activo: false }),
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(
      service.actualizar('u1', { rolId: 'r-mesero' }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('cambiar solo el nombre no evalúa la regla', async () => {
    const { service, tx } = setup(0);
    await service.actualizar('u1', { nombre: 'Nuevo' });
    expect(tx.contarAdministradoresActivos).not.toHaveBeenCalled();
  });

  it('eliminar: propio usuario e histórico se rechazan; sin historial elimina', async () => {
    const { service, tx } = setup(1);
    await expect(service.eliminar('u1', 'u1')).rejects.toBeInstanceOf(
      ConflictError,
    );
    tx.eliminar.mockResolvedValueOnce('historial');
    await expect(service.eliminar('u2', 'u1')).rejects.toBeInstanceOf(
      ConflictError,
    );
    await service.eliminar('u2', 'u1');
    expect(tx.eliminar).toHaveBeenCalledWith('u2');
  });

  it('rol inexistente o usuario inexistente → 404', async () => {
    const { service, tx } = setup(1);
    tx.existeRol.mockResolvedValueOnce(false);
    await expect(
      service.actualizar('u1', { rolId: 'x' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    tx.actualizar.mockResolvedValueOnce(false);
    await expect(
      service.actualizar('u9', { nombre: 'X' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
