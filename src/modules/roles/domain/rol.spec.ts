import { ConflictError } from '../../../shared/domain/errors';
import { PERMISOS } from '../../../shared/domain/permiso';
import {
  quitaPermisoUsuarios,
  type RolVista,
  validarBorradoRol,
  validarCambioRol,
} from './rol';

const rol = (over: Partial<RolVista>): RolVista => ({
  id: 'r',
  nombre: 'Caja',
  esSistema: true,
  permisos: ['cocina', 'cobrar', 'cierre'],
  usuarios: 0,
  creadoEl: new Date(),
  ...over,
});

describe('reglas de roles', () => {
  it('Admin no admite cambios de permisos', () => {
    const admin = rol({ nombre: 'Admin', permisos: [...PERMISOS] });
    expect(() => validarCambioRol(admin, { permisos: ['pedidos'] })).toThrow(
      ConflictError,
    );
  });

  it('los roles de sistema no se renombran, pero Caja sí puede cambiar permisos', () => {
    expect(() => validarCambioRol(rol({}), { nombre: 'Cajero' })).toThrow(
      ConflictError,
    );
    expect(() =>
      validarCambioRol(rol({}), { nombre: 'Caja', permisos: ['cobrar'] }),
    ).not.toThrow();
  });

  it('un rol de sistema o asignado no se borra', () => {
    expect(() => validarBorradoRol(rol({}))).toThrow(ConflictError);
    expect(() =>
      validarBorradoRol(rol({ esSistema: false, usuarios: 2 })),
    ).toThrow(ConflictError);
    expect(() => validarBorradoRol(rol({ esSistema: false }))).not.toThrow();
  });

  it('detecta cuando se quita el permiso usuarios', () => {
    expect(quitaPermisoUsuarios(['usuarios', 'cifras'], ['cifras'])).toBe(true);
    expect(quitaPermisoUsuarios(['usuarios'], undefined)).toBe(false);
    expect(quitaPermisoUsuarios(['cifras'], [])).toBe(false);
  });
});
