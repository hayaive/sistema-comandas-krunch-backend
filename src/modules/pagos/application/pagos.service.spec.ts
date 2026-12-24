import {
  ConflictError,
  InvalidInputError,
  NotFoundError,
} from '../../../shared/domain/errors';
import { calcularPago } from '../domain/pago';
import { PagosService, repartirVuelto } from './pagos.service';
import type { CobroTx, MetodoCobro, PagosRepository } from './pagos.repository';

function setup(
  metodo: MetodoCobro | null,
  pedido: { totalUsd: number } | null,
  estado: string | null = null,
  tasa = 124.5,
) {
  const tx: jest.Mocked<CobroTx> = {
    marcarPagado: jest.fn().mockResolvedValue(pedido),
    estadoDe: jest.fn().mockResolvedValue(estado),
    tasaVigente: jest.fn().mockResolvedValue(tasa),
    insertarPago: jest.fn().mockResolvedValue('pago1'),
  };
  const repo = {
    metodo: jest.fn((id: string) =>
      Promise.resolve(metodo ? { ...metodo, id } : null),
    ),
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

  it('repartirVuelto: nunca supera lo recibido en cada parte', () => {
    // $20 + $1 para un total de $11: excedente $10.
    expect(repartirVuelto([2000, 100], 1000)).toEqual([900, 100]);
    expect(repartirVuelto([800, 1000], 500)).toEqual([0, 500]);
    expect(repartirVuelto([500], 0)).toEqual([0]);
  });

  it('vuelto mayor que la última parte: se redistribuye y ningún método queda negativo', async () => {
    const { service, tx } = setup(bs, { totalUsd: 11 });
    await service.cobrar(
      'p1',
      [
        { metodoId: 'm-ef', montoUsd: 20 },
        { metodoId: 'm-bs', montoUsd: 1 },
      ],
      'u1',
    );
    // Última parte: vuelto $1 (neto $0, no -$9); el resto, de la primera.
    expect(tx.insertarPago).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ montoUsd: 20, vueltoUsd: 9 }),
    );
    expect(tx.insertarPago).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ montoUsd: 1, vueltoUsd: 1, vueltoBs: 124.5 }),
    );
  });

  it('montoBs real: se guarda tal cual, sin reconstruir desde el $ redondeado', async () => {
    // Bs 5.000 a tasa 939 = $5.32 redondeado; antes se registraba Bs 4.995,48.
    const { service, tx } = setup(bs, { totalUsd: 5.32 }, null, 939);
    await service.cobrar(
      'p1',
      [{ metodoId: 'm-bs', montoUsd: 5.32, montoBs: 5000 }],
      'u1',
    );
    expect(tx.insertarPago).toHaveBeenCalledWith(
      expect.objectContaining({
        montoUsd: 5.32,
        montoBs: 5000,
        vueltoBs: null,
      }),
    );
  });

  it('montoBs real con vuelto: el vuelto en Bs es lo recibido menos lo debido', async () => {
    // Total $5, pagó Bs 5.000 (=$5.32): vuelto $0.32 = Bs 305 reales.
    const { service, tx } = setup(bs, { totalUsd: 5 }, null, 939);
    await service.cobrar(
      'p1',
      [{ metodoId: 'm-bs', montoUsd: 5.32, montoBs: 5000 }],
      'u1',
    );
    expect(tx.insertarPago).toHaveBeenCalledWith(
      expect.objectContaining({
        montoUsd: 5.32,
        montoBs: 5000,
        vueltoUsd: 0.32,
        vueltoBs: 305,
      }),
    );
  });

  it('solo montoBs: el $ se deduce con la tasa y el Bs queda exacto', async () => {
    const { service, tx } = setup(bs, { totalUsd: 5.32 }, null, 939);
    await service.cobrar('p1', [{ metodoId: 'm-bs', montoBs: 5000 }], 'u1');
    expect(tx.insertarPago).toHaveBeenCalledWith(
      expect.objectContaining({ montoUsd: 5.32, montoBs: 5000 }),
    );
  });

  it('montoBs incoherente con montoUsd, o en método $, se rechaza', async () => {
    const incoherente = setup(bs, { totalUsd: 5 }, null, 939);
    await expect(
      incoherente.service.cobrar(
        'p1',
        [{ metodoId: 'm-bs', montoUsd: 100, montoBs: 100 }],
        'u1',
      ),
    ).rejects.toBeInstanceOf(InvalidInputError);
    expect(incoherente.tx.insertarPago).not.toHaveBeenCalled();

    const enDolares = setup({ ...bs, moneda: 'usd' }, { totalUsd: 5 });
    await expect(
      enDolares.service.cobrar(
        'p1',
        [{ metodoId: 'm-usd', montoUsd: 5, montoBs: 5000 }],
        'u1',
      ),
    ).rejects.toBeInstanceOf(InvalidInputError);
  });

  it('mixto con una parte sin monto se rechaza', async () => {
    const { service } = setup(bs, { totalUsd: 10 });
    await expect(
      service.cobrar(
        'p1',
        [{ metodoId: 'm-bs', montoUsd: 5 }, { metodoId: 'm-bs' }],
        'u1',
      ),
    ).rejects.toBeInstanceOf(InvalidInputError);
  });
});

describe('cobro · total $0 (cortesía)', () => {
  it('un pedido de $0 se cobra sin monto y queda pagado con parte en $0', async () => {
    const { service, tx } = setup(bs, { totalUsd: 0 });
    await service.cobrar('p1', [{ metodoId: 'm-bs' }], 'u1');
    expect(tx.insertarPago).toHaveBeenCalledWith(
      expect.objectContaining({ montoUsd: 0, vueltoUsd: 0 }),
    );
  });

  it('con total > 0 una parte en $0 sigue rechazada', async () => {
    const { service, tx } = setup(bs, { totalUsd: 5 });
    await expect(
      service.cobrar(
        'p1',
        [
          { metodoId: 'm-bs', montoUsd: 0 },
          { metodoId: 'm-bs', montoUsd: 5 },
        ],
        'u1',
      ),
    ).rejects.toThrow(/mayor que cero/);
    expect(tx.insertarPago).not.toHaveBeenCalled();
  });
});
