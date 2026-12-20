import { ForbiddenError } from '../../../shared/domain/errors';
import type { Cartelera } from '../domain/configuracion';
import { ConfiguracionService } from './configuracion.service';
import type { ConfiguracionRepository } from './configuracion.repository';

const cartelera: Cartelera = {
  tvActiva: true,
  plantilla: 'grid',
  titulo: 'MENÚ',
  mostrarPrecios: false,
  incluirPedidosListos: true,
  segundosPorPantalla: 9,
  secciones: [],
};

function setup(c: Cartelera) {
  const repo = {
    negocio: jest.fn().mockResolvedValue({ nombreNegocio: 'Krunch' }),
    cartelera: jest.fn().mockResolvedValue(c),
    seccionesConPlatos: jest.fn().mockResolvedValue([]),
    tasaVigente: jest.fn().mockResolvedValue(124.5),
    pedidosVivos: jest.fn().mockResolvedValue([
      { numeroDia: 3, estado: 'cocina' },
      { numeroDia: 1, estado: 'cobrar' },
    ]),
    reiniciarDatosPrueba: jest
      .fn()
      .mockResolvedValue({ pagos: 1, pedidos: 2, jornadas: 1, platos: 3 }),
    inventario: jest.fn().mockResolvedValue({}),
    respaldo: jest.fn().mockResolvedValue({}),
    limpiarPruebas: jest.fn().mockResolvedValue({
      pedidos: 2,
      pagos: 1,
      jornadas: 1,
      usuarios: 1,
      sesiones: 3,
      tasas: 4,
      conservados: { platos: 5, categorias: 2, admin: 'admin' },
    }),
  };
  return {
    repo,
    service: new ConfiguracionService(
      repo as unknown as ConfiguracionRepository,
    ),
  };
}

describe('vista TV pública', () => {
  it('TV apagada: solo el nombre del negocio', async () => {
    const { service, repo } = setup({ ...cartelera, tvActiva: false });
    await expect(service.vistaTv()).resolves.toEqual({
      activa: false,
      nombreNegocio: 'Krunch',
    });
    expect(repo.seccionesConPlatos).not.toHaveBeenCalled();
  });

  it('separa pedidos en cocina y listos, sin tasa si no se muestran precios', async () => {
    const { service, repo } = setup(cartelera);
    const vista = await service.vistaTv();
    expect(vista).toMatchObject({
      activa: true,
      tasaBcv: null,
      pedidos: { enCocina: [3], listos: [1] },
    });
    expect(repo.tasaVigente).not.toHaveBeenCalled();
  });
});

describe('reinicio de datos: guarda de entorno', () => {
  it('reactivado temporalmente por defecto (sin variable) → ejecuta', async () => {
    const { service, repo } = setup(cartelera);
    await expect(service.reiniciarDatosPrueba('u1')).resolves.toEqual({
      pagos: 1,
      pedidos: 2,
      jornadas: 1,
      platos: 3,
    });
    expect(repo.reiniciarDatosPrueba).toHaveBeenCalledTimes(1);
  });

  it('con ALLOW_DATA_RESET=false explícito → 403', async () => {
    const { repo } = setup(cartelera);
    const config = { get: jest.fn().mockReturnValue('false') };
    const service = new ConfiguracionService(
      repo as unknown as ConfiguracionRepository,
      config as never,
    );
    await expect(service.reiniciarDatosPrueba('u1')).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(repo.reiniciarDatosPrueba).not.toHaveBeenCalled();
  });

  it('con ALLOW_DATA_RESET=true → ejecuta y devuelve los conteos', async () => {
    const { repo } = setup(cartelera);
    const config = { get: jest.fn().mockReturnValue('true') };
    const service = new ConfiguracionService(
      repo as unknown as ConfiguracionRepository,
      config as never,
    );
    await expect(service.reiniciarDatosPrueba('u1')).resolves.toEqual({
      pagos: 1,
      pedidos: 2,
      jornadas: 1,
      platos: 3,
    });
    expect(repo.reiniciarDatosPrueba).toHaveBeenCalledTimes(1);
  });
});

describe('limpieza de pruebas: guarda de entorno', () => {
  it('reactivada temporalmente por defecto → ejecuta', async () => {
    const { service, repo } = setup(cartelera);
    await expect(service.limpiarPruebas('u1')).resolves.toMatchObject({
      conservados: { platos: 5, categorias: 2, admin: 'admin' },
    });
    expect(repo.limpiarPruebas).toHaveBeenCalledTimes(1);
  });
  it('con ALLOW_DATA_RESET=false explícito → 403 y no borra', async () => {
    const { repo } = setup(cartelera);
    const service = new ConfiguracionService(
      repo as unknown as ConfiguracionRepository,
      { get: jest.fn().mockReturnValue('false') } as never,
    );
    await expect(service.limpiarPruebas('u1')).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(repo.limpiarPruebas).not.toHaveBeenCalled();
  });
  it('con ALLOW_DATA_RESET=true → ejecuta conservando platos/categorías/admin', async () => {
    const { repo } = setup(cartelera);
    const service = new ConfiguracionService(
      repo as unknown as ConfiguracionRepository,
      { get: jest.fn().mockReturnValue('true') } as never,
    );
    await expect(service.limpiarPruebas('u1')).resolves.toMatchObject({
      conservados: { platos: 5, categorias: 2, admin: 'admin' },
    });
  });
});
