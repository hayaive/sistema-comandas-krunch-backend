import { ConflictError } from '../../../shared/domain/errors';
import { JornadasService } from './jornadas.service';
import type { CierreTx, JornadasRepository } from './jornadas.repository';

function setup(
  jornada: { id: string; numero: number } | null,
  pendientes: number,
) {
  const tx: jest.Mocked<CierreTx> = {
    bloquearJornadaAbierta: jest.fn().mockResolvedValue(jornada),
    contarPendientes: jest.fn().mockResolvedValue(pendientes),
    pagosCobrados: jest.fn().mockResolvedValue([
      {
        metodo: 'Efectivo $',
        moneda: 'usd',
        montoUsd: 5,
        montoBs: null,
        vueltoUsd: 0,
        vueltoBs: null,
      },
      {
        metodo: 'Pago móvil',
        moneda: 'bs',
        montoUsd: 2.5,
        montoBs: 311.25,
        vueltoUsd: 0,
        vueltoBs: null,
      },
    ]),
    cerrar: jest.fn(),
    abrir: jest.fn(),
  };
  const repo = {
    transaccionCierre: jest.fn((fn: (t: CierreTx) => Promise<unknown>) =>
      fn(tx),
    ),
    obtenerCierre: jest.fn().mockResolvedValue({ id: 'j1' }),
    actual: jest.fn(),
    cierres: jest.fn(),
  } as unknown as JornadasRepository;
  return { tx, service: new JornadasService(repo) };
}

describe('JornadasService.cerrar', () => {
  it('cierra con los totales y abre la jornada siguiente', async () => {
    const { service, tx } = setup({ id: 'j1', numero: 4 }, 0);
    await service.cerrar('u1');
    expect(tx.cerrar).toHaveBeenCalledWith(
      'j1',
      'u1',
      expect.objectContaining({ totalUsd: 7.5, numPedidos: 2 }),
    );
    expect(tx.abrir).toHaveBeenCalledWith(5);
  });

  it('con pedidos en cocina o por cobrar → 409 y no cierra', async () => {
    const { service, tx } = setup({ id: 'j1', numero: 4 }, 2);
    await expect(service.cerrar('u1')).rejects.toMatchObject({
      details: { pendientes: 2 },
    });
    expect(tx.cerrar).not.toHaveBeenCalled();
    expect(tx.abrir).not.toHaveBeenCalled();
  });

  it('sin jornada abierta → 409', async () => {
    const { service } = setup(null, 0);
    await expect(service.cerrar('u1')).rejects.toBeInstanceOf(ConflictError);
  });
});
