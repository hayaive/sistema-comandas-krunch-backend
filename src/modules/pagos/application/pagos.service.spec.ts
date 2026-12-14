import { ConflictError, NotFoundError } from '../../../shared/domain/errors';
import { calcularPago } from '../domain/pago';
import { PagosService } from './pagos.service';
import type { CobroTx, MetodoCobro, PagosRepository } from './pagos.repository';

function setup(
  metodo: MetodoCobro | null,
  pedido: { totalUsd: number } | null,
  estado: string | null = null,
) {
  const tx: jest.Mocked<CobroTx> = {
    marcarPagado: jest.fn().mockResolvedValue(pedido),
    estadoDe: jest.fn().mockResolvedValue(estado),
    tasaVigente: jest.fn().mockResolvedValue(124.5),
    insertarPago: jest.fn().mockResolvedValue('pago1'),
  };
  const repo = {
    metodo: jest.fn().mockResolvedValue(metodo),
    transaccionCobro: jest.fn((fn: (t: CobroTx) => Promise<unknown>) => fn(tx)),
    obtener: jest.fn().mockResolvedValue({ id: 'pago1' }),
    listarPorJornada: jest.fn(),
    historialVentas: jest.fn(),
  } as unknown as PagosRepository;
  return { tx, service: new PagosService(repo) };
}

const bs: MetodoCobro = {
  id: 'm-bs',
  nombre: 'Pago móvil',
  moneda: 'bs',
  activo: true,
};

describe('cobro', () => {
  it('calcularPago: Bs solo para métodos en bolívares, con la tasa del cobro', () => {
    expect(calcularPago(6.5, 'bs', 124.5)).toEqual({
      montoUsd: 6.5,
      montoBs: 809.25,
      tasaBcv: 124.5,
      vueltoUsd: 0,
      vueltoBs: null,
    });
    expect(calcularPago(6.5, 'usd', 124.5)).toEqual({
      montoUsd: 6.5,
      montoBs: null,
      tasaBcv: 124.5,
      vueltoUsd: 0,
      vueltoBs: null,
    });
    // Con excedente: guarda lo recibido y el vuelto con su equivalente en Bs.
    expect(calcularPago(20, 'usd', 124.5, 7)).toEqual({
      montoUsd: 20,
      montoBs: null,
      tasaBcv: 124.5,
      vueltoUsd: 7,
      vueltoBs: 871.5,
    });
  });

  it('cobra un pedido en «cobrar»: marca pagado → lee tasa → inserta pago', async () => {
    const { service, tx } = setup(bs, { totalUsd: 13 });
    await service.cobrar('p1', [{ metodoId: 'm-bs' }], 'u1');
    expect(tx.insertarPago).toHaveBeenCalledWith({
      pedidoId: 'p1',
      metodoId: 'm-bs',
      cobradoPorId: 'u1',
      montoUsd: 13,
      montoBs: 1618.5,
      tasaBcv: 124.5,
      vueltoUsd: 0,
      vueltoBs: null,
    });
  });

  it('un pedido que no está en «cobrar» (p. ej. en cocina o ya pagado) → 409', async () => {
    const { service, tx } = setup(bs, null, 'cocina');
    await expect(
      service.cobrar('p1', [{ metodoId: 'm-bs' }], 'u1'),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(tx.insertarPago).not.toHaveBeenCalled();
  });

  it('pedido inexistente → 404; método inactivo → 409; método inexistente → 404', async () => {
    await expect(
      setup(bs, null, null).service.cobrar('p9', [{ metodoId: 'm-bs' }], 'u1'),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      setup({ ...bs, activo: false }, { totalUsd: 1 }).service.cobrar(
        'p1',
        [{ metodoId: 'm' }],
        'u1',
      ),
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(
      setup(null, { totalUsd: 1 }).service.cobrar(
        'p1',
        [{ metodoId: 'x' }],
        'u1',
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
  it('pago mixto: dos partes que suman el total insertan dos pagos', async () => {
    const { service, tx } = setup(bs, { totalUsd: 13 });
    await service.cobrar(
      'p1',
      [
        { metodoId: 'm-bs', montoUsd: 8 },
        { metodoId: 'm-bs', montoUsd: 5 },
      ],
      'u1',
    );
    expect(tx.insertarPago).toHaveBeenCalledTimes(2);
    expect(tx.insertarPago).toHaveBeenNthCalledWith(1, {
      pedidoId: 'p1',
      metodoId: 'm-bs',
      cobradoPorId: 'u1',
      montoUsd: 8,
      montoBs: 996,
      tasaBcv: 124.5,
      vueltoUsd: 0,
      vueltoBs: null,
    });
  });

  it('insuficiente (mixto o simple) → rechaza y no inserta nada', async () => {
    const mixto = setup(bs, { totalUsd: 13 });
    await expect(
      mixto.service.cobrar(
        'p1',
        [
          { metodoId: 'm-bs', montoUsd: 8 },
          { metodoId: 'm-bs', montoUsd: 4 },
        ],
        'u1',
      ),
    ).rejects.toThrow(
      'Faltan $1.00 para completar el total de $13.00; no se puede cobrar incompleto',
    );
    expect(mixto.tx.insertarPago).not.toHaveBeenCalled();

    const simple = setup(bs, { totalUsd: 13 });
    await expect(
      simple.service.cobrar('p1', [{ metodoId: 'm-bs', montoUsd: 10 }], 'u1'),
    ).rejects.toThrow('Faltan $3.00');
    expect(simple.tx.insertarPago).not.toHaveBeenCalled();
  });

  it('excedente simple: guarda lo recibido y el vuelto en esa parte', async () => {
    const { service, tx } = setup(bs, { totalUsd: 13 });
    await service.cobrar('p1', [{ metodoId: 'm-bs', montoUsd: 20 }], 'u1');
    expect(tx.insertarPago).toHaveBeenCalledTimes(1);
    expect(tx.insertarPago).toHaveBeenCalledWith({
      pedidoId: 'p1',
      metodoId: 'm-bs',
      cobradoPorId: 'u1',
      montoUsd: 20,
      montoBs: 2490,
      tasaBcv: 124.5,
      vueltoUsd: 7,
      vueltoBs: 871.5,
    });
  });

  it('excedente mixto: el vuelto va solo en la última parte', async () => {
    const { service, tx } = setup(bs, { totalUsd: 13 });
    await service.cobrar(
      'p1',
      [
        { metodoId: 'm-bs', montoUsd: 8 },
        { metodoId: 'm-bs', montoUsd: 10 },
      ],
      'u1',
    );
    expect(tx.insertarPago).toHaveBeenCalledTimes(2);
    expect(tx.insertarPago).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ montoUsd: 8, vueltoUsd: 0, vueltoBs: null }),
    );
    expect(tx.insertarPago).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        montoUsd: 10,
        montoBs: 1245,
        vueltoUsd: 5,
        vueltoBs: 622.5,
      }),
    );
  });
});
