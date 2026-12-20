import { InvalidInputError } from '../../../shared/domain/errors';
import { CatalogoService } from './catalogo.service';
import type { CatalogoRepository } from './catalogo.repository';

function setup(tasa: number | null = 939) {
  const repo = {
    existeCategoria: jest.fn().mockResolvedValue(true),
    tasaVigente: jest.fn().mockResolvedValue(tasa),
    crearPlato: jest.fn((d: unknown) => Promise.resolve(d)),
    obtenerPlato: jest.fn().mockResolvedValue({
      id: 'p1',
      nombre: 'Malta',
      categoriaId: 'c1',
      precio: 1,
      precioUsd: 1,
      moneda: 'usd',
    }),
    actualizarPlato: jest.fn((id: string, c: unknown) =>
      Promise.resolve({ id, ...(c as object) }),
    ),
  };
  return {
    repo,
    service: new CatalogoService(repo as unknown as CatalogoRepository),
  };
}

const plato = {
  nombre: 'Nuevo',
  categoriaId: 'c1',
  precioUsd: 5,
  moneda: 'usd' as const,
  fotoUrl: '',
  disponible: true,
  enTv: true,
  orden: 0,
};

describe('CatalogoService · validación de precio', () => {
  it('precio $0 sin explícito se rechaza; con permitirPrecioCero se acepta', async () => {
    const { service, repo } = setup();
    await expect(
      service.crearPlato({ ...plato, precioUsd: 0 }),
    ).rejects.toBeInstanceOf(InvalidInputError);
    expect(repo.crearPlato).not.toHaveBeenCalled();
    await service.crearPlato({ ...plato, precioUsd: 0 }, true);
    expect(repo.crearPlato).toHaveBeenCalled();
  });

  it('plato en Bs que redondea a $0.00 se rechaza (Bs 4,69 a tasa 939)', async () => {
    const { service, repo } = setup(939);
    await expect(
      service.crearPlato({ ...plato, precioUsd: 4.69, moneda: 'bs' }),
    ).rejects.toThrow(/redondea a \$0\.00/);
    expect(repo.crearPlato).not.toHaveBeenCalled();
    await service.crearPlato({ ...plato, precioUsd: 1000, moneda: 'bs' });
    expect(repo.crearPlato).toHaveBeenCalled();
  });

  it('actualizar a moneda Bs con precio pequeño se valida contra el plato actual', async () => {
    const { service } = setup(939);
    await expect(
      service.actualizarPlato('p1', { moneda: 'bs', precioUsd: 2 }),
    ).rejects.toBeInstanceOf(InvalidInputError);
    await expect(
      service.actualizarPlato('p1', { precioUsd: 0 }),
    ).rejects.toBeInstanceOf(InvalidInputError);
    await expect(
      service.actualizarPlato('p1', { precioUsd: 0 }, true),
    ).resolves.toBeDefined();
  });
});
