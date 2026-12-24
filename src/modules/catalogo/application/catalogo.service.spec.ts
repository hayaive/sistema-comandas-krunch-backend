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
    ajustarStock: jest.fn((id: string, delta: number, motivo: string) =>
      Promise.resolve({
        plato: { id, stockCantidad: 10 + delta, agotadoPorStock: false },
        movimiento: { id: 'm1', platoId: id, delta, motivo },
      }),
    ),
    historialStock: jest.fn().mockResolvedValue([{ id: 'm1' }]),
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
  stockCantidad: null,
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

describe('CatalogoService · stock opcional', () => {
  it('stock negativo o no entero se rechaza al crear y editar; null y 0 valen', async () => {
    const { service, repo } = setup();
    await expect(
      service.crearPlato({ ...plato, stockCantidad: -1 }),
    ).rejects.toBeInstanceOf(InvalidInputError);
    await expect(
      service.crearPlato({ ...plato, stockCantidad: 1.5 }),
    ).rejects.toBeInstanceOf(InvalidInputError);
    expect(repo.crearPlato).not.toHaveBeenCalled();
    await service.crearPlato({ ...plato, stockCantidad: 0 });
    await service.crearPlato({ ...plato, stockCantidad: null });
    /* PATCH sin flag no toca el stock (valor viejo de la ficha): se ignora. */
    await service.actualizarPlato('p1', { nombre: 'X', stockCantidad: 99 });
    expect(repo.actualizarPlato).toHaveBeenLastCalledWith(
      'p1',
      { nombre: 'X', stockCantidad: undefined },
      undefined,
    );
    /* Con actualizarStock explícito sí se valida y se aplica. */
    await expect(
      service.actualizarPlato('p1', { stockCantidad: -2 }, false, 'u1', true),
    ).rejects.toBeInstanceOf(InvalidInputError);
    await service.actualizarPlato(
      'p1',
      { stockCantidad: null },
      false,
      'u1',
      true,
    );
    expect(repo.actualizarPlato).toHaveBeenLastCalledWith(
      'p1',
      { stockCantidad: null },
      'u1',
    );
  });

  it('ajuste: delta 0 o motivo vacío se rechaza; válido devuelve plato + movimiento', async () => {
    const { service, repo } = setup();
    await expect(
      service.ajustarStock('p1', 0, 'conteo', 'u1'),
    ).rejects.toBeInstanceOf(InvalidInputError);
    await expect(
      service.ajustarStock('p1', 5, '  ', 'u1'),
    ).rejects.toBeInstanceOf(InvalidInputError);
    expect(repo.ajustarStock).not.toHaveBeenCalled();
    const r = await service.ajustarStock('p1', 5, ' llegó mercancía ', 'u1');
    expect(repo.ajustarStock).toHaveBeenCalledWith(
      'p1',
      5,
      'llegó mercancía',
      'u1',
    );
    expect(r).toMatchObject({
      stockCantidad: 15,
      movimiento: { delta: 5, motivo: 'llegó mercancía' },
    });
  });

  it('historial pide los últimos 50', async () => {
    const { service, repo } = setup();
    await expect(service.historialStock('p1')).resolves.toHaveLength(1);
    expect(repo.historialStock).toHaveBeenCalledWith('p1', 50);
  });
});
