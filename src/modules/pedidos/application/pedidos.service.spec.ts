import { ConflictError, NotFoundError } from '../../../shared/domain/errors';
import { PedidosService } from './pedidos.service';
import type { PedidosRepository } from './pedidos.repository';

function setup() {
  const repo = {
    platosPorIds: jest
      .fn()
      .mockResolvedValue([
        { id: 'a', nombre: 'Pepito', precioUsd: 6.5, disponible: true },
      ]),
    crear: jest.fn().mockResolvedValue('p1'),
    obtener: jest.fn().mockResolvedValue({ id: 'p1', numeroDia: 7 }),
    listar: jest.fn(),
    activos: jest.fn(),
    marcarListo: jest.fn(),
    anular: jest.fn(),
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
});
