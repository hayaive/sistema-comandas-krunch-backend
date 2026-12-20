import { ConflictError } from '../../../shared/domain/errors';
import { JornadasService } from './jornadas.service';
import type { CierreTx, JornadasRepository } from './jornadas.repository';

function setup(
  jornada: { id: string; numero: number } | null,
  pendientes: number,
  opciones: {
    pedidos?: number;
    ultimoCierre?: { id: string; cerradaEl: Date } | null;
  } = {},
) {
  const tx: jest.Mocked<CierreTx> = {
    bloquearJornadaAbierta: jest.fn().mockResolvedValue(jornada),
    contarPendientes: jest.fn().mockResolvedValue(pendientes),
    contarPedidos: jest.fn().mockResolvedValue(opciones.pedidos ?? 2),
    ultimoCierre: jest.fn().mockResolvedValue(opciones.ultimoCierre ?? null),
    pagosCobrados: jest.fn().mockResolvedValue([
      {
        pedidoId: 'p1',
        metodo: 'Efectivo $',
        moneda: 'usd',
        montoUsd: 5,
        montoBs: null,
        vueltoUsd: 0,
        vueltoBs: null,
      },
      {
        pedidoId: 'p2',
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

  it('reintento: jornada vacía y cierre reciente → devuelve el cierre existente, no cierra la nueva', async () => {
    const { service, tx } = setup({ id: 'j2', numero: 5 }, 0, {
      pedidos: 0,
      ultimoCierre: { id: 'j1', cerradaEl: new Date() },
    });
    await service.cerrar('u1');
    expect(tx.cerrar).not.toHaveBeenCalled();
    expect(tx.abrir).not.toHaveBeenCalled();
  });

  it('jornada vacía pero último cierre viejo → cierra normal (día sin ventas)', async () => {
    const { service, tx } = setup({ id: 'j2', numero: 5 }, 0, {
      pedidos: 0,
      ultimoCierre: {
        id: 'j1',
        cerradaEl: new Date(Date.now() - 24 * 60 * 60_000),
      },
    });
    // pagosCobrados del mock suma 7.5; aquí solo importa que sí cierra.
    await service.cerrar('u1');
    expect(tx.cerrar).toHaveBeenCalled();
    expect(tx.abrir).toHaveBeenCalledWith(6);
  });

  it('sin jornada abierta → 409', async () => {
    const { service } = setup(null, 0);
    await expect(service.cerrar('u1')).rejects.toBeInstanceOf(ConflictError);
  });
});
