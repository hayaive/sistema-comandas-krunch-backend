import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../../shared/domain/errors';
import { PedidosService } from './pedidos.service';
import type { PedidosRepository } from './pedidos.repository';

function setup() {
  const repo = {
    platosPorIds: jest.fn().mockResolvedValue([
      {
        id: 'a',
        nombre: 'Pepito',
        precioUsd: 6.5,
        moneda: 'usd',
        disponible: true,
        stockCantidad: null,
      },
    ]),
    tasaVigente: jest.fn().mockResolvedValue(939),
    crear: jest.fn().mockResolvedValue('p1'),
    permisosDe: jest.fn().mockResolvedValue(['pedidos']),
    porClaveIdempotencia: jest.fn().mockResolvedValue(null),
    obtener: jest.fn().mockResolvedValue({ id: 'p1', numeroDia: 7 }),
    listar: jest.fn(),
    activos: jest.fn(),
    marcarListo: jest.fn(),
    anular: jest.fn(),
    editar: jest.fn(),
    estadoDe: jest.fn(),
  } satisfies Record<keyof PedidosRepository, jest.Mock>;
  return {
    repo,
    service: new PedidosService(repo),
  };
}

describe('PedidosService', () => {
  it('crea el pedido con el total calculado y devuelve la vista con su correlativo', async () => {
    const { service, repo } = setup();
    const r = await service.crear(
      [{ platoId: 'a', cantidad: 2, nota: '' }],
      '',
      '',
      'u1',
    );
    expect(repo.crear).toHaveBeenCalledWith(
      expect.objectContaining({ totalUsd: 13, tipo: 'mostrador' }),
      'u1',
      undefined,
    );
    expect(r.numeroDia).toBe(7);
  });

  it('sin jornada abierta (el correlativo no actualiza ninguna fila) → 409', async () => {
    const { service, repo } = setup();
    repo.crear.mockResolvedValue(null);
    await expect(
      service.crear([{ platoId: 'a', cantidad: 1, nota: '' }], '', '', 'u1'),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('marcar listo fuera de «cocina» → 409 con el estado; inexistente → 404', async () => {
    const { service, repo } = setup();
    repo.marcarListo.mockResolvedValue(false);
    repo.estadoDe.mockResolvedValueOnce('pagado');
    await expect(service.marcarListo('p1')).rejects.toMatchObject({
      details: { estado: 'pagado' },
    });
    repo.estadoDe.mockResolvedValueOnce(null);
    await expect(service.marcarListo('p9')).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('editar: pide solo los platos de las líneas nuevas; pedido inexistente → 404', async () => {
    const { service, repo } = setup();
    repo.editar.mockImplementation(
      (
        _id: string,
        _u: string,
        editar: (
          e: string,
          i: unknown[],
          t: number | null,
          tomadoPor: string,
        ) => unknown,
      ) => Promise.resolve(!!editar('cocina', [], null, 'u1')),
    );
    await service.editar(
      'p1',
      [{ platoId: 'a', cantidad: 1, nota: '' }],
      '',
      '',
      'u1',
    );
    expect(repo.platosPorIds).toHaveBeenCalledWith(['a']);
    repo.editar.mockResolvedValue(false);
    await expect(
      service.editar(
        'p9',
        [{ platoId: 'a', cantidad: 1, nota: '' }],
        '',
        '',
        'u1',
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('crear con clave de idempotencia la pasa al repositorio', async () => {
    const { service, repo } = setup();
    await service.crear(
      [{ platoId: 'a', cantidad: 1, nota: '' }],
      'Ana',
      '',
      'u1',
      'clave-12345678',
    );
    expect(repo.crear).toHaveBeenCalledWith(
      expect.anything(),
      'u1',
      'clave-12345678',
    );
  });

  it('editar el pedido de otro sin caja → 403; con cobrar → sí', async () => {
    const { service, repo } = setup();
    repo.editar.mockImplementation(
      (
        _id: string,
        _u: string,
        editar: (
          e: string,
          i: unknown[],
          t: number | null,
          tomadoPor: string,
        ) => unknown,
      ) => Promise.resolve(!!editar('cocina', [], null, 'otro')),
    );
    await expect(
      service.editar(
        'p1',
        [{ platoId: 'a', cantidad: 1, nota: '' }],
        '',
        '',
        'u1',
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    repo.permisosDe.mockResolvedValue(['cobrar']);
    await expect(
      service.editar(
        'p1',
        [{ platoId: 'a', cantidad: 1, nota: '' }],
        '',
        '',
        'u1',
      ),
    ).resolves.toMatchObject({ id: 'p1' });
  });

  it('anular pagado exige cierre/usuarios: con solo cobrar → 403', async () => {
    const { service, repo } = setup();
    repo.permisosDe.mockResolvedValue(['cobrar', 'cocina']);
    repo.anular.mockResolvedValue(false);
    repo.estadoDe.mockResolvedValue('pagado');
    await expect(service.anular('p1', 'error', 'u1')).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(repo.anular).toHaveBeenCalledWith('p1', 'u1', 'error', false);
  });

  it('anular pagado con cierre → pasa permitirPagado=true', async () => {
    const { service, repo } = setup();
    repo.permisosDe.mockResolvedValue(['cobrar', 'cierre']);
    repo.anular.mockResolvedValue(true);
    await service.anular('p1', 'error', 'u1');
    expect(repo.anular).toHaveBeenCalledWith('p1', 'u1', 'error', true);
  });
});
