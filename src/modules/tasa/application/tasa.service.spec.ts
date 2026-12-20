import { ConflictError } from '../../../shared/domain/errors';
import { TasaService } from './tasa.service';

describe('TasaService.cambiar', () => {
  const vigente = {
    id: 't1',
    tasa: 124.5,
    origen: 'semilla' as const,
    cambiadoPor: null,
    creadoEl: new Date(),
  };

  function setup() {
    const repo = {
      vigente: jest.fn().mockResolvedValue(vigente),
      registrar: jest
        .fn()
        .mockResolvedValue({ ...vigente, id: 't2', tasa: 130 }),
      historial: jest.fn(),
    };
    const fuente = {
      obtener: jest
        .fn()
        .mockResolvedValue({ tasa: 130.123456, fuente: 'bcv.org.ve' }),
    };
    return {
      repo,
      fuente,
      service: new TasaService(repo, fuente),
    };
  }

  it('si la tasa es igual a la vigente no inserta nada', async () => {
    const { service, repo } = setup();
    await expect(service.cambiar(124.5, 'u1')).resolves.toEqual({
      cambiada: false,
      tasa: vigente,
    });
    expect(repo.registrar).not.toHaveBeenCalled();
  });

  it('si cambia agrega un registro nuevo', async () => {
    const { service, repo } = setup();
    const r = await service.cambiar(130, 'u1');
    expect(repo.registrar).toHaveBeenCalledWith(130, 'manual', 'u1');
    expect(r.cambiada).toBe(true);
  });

  it('sincronizar BCV: redondea a 4 decimales y registra con origen «bcv» sin usuario', async () => {
    const { service, repo } = setup();
    const r = await service.sincronizarBcv();
    expect(repo.registrar).toHaveBeenCalledWith(130.1235, 'bcv', null);
    expect(r).toMatchObject({ cambiada: true, fuente: 'bcv.org.ve' });
  });

  it('sincronizar BCV: igual a la vigente no inserta; salto absurdo → 409 sin guardar', async () => {
    const { service, repo, fuente } = setup();
    fuente.obtener.mockResolvedValueOnce({ tasa: 124.5, fuente: 'x' });
    await expect(service.sincronizarBcv()).resolves.toMatchObject({
      cambiada: false,
    });
    repo.vigente.mockResolvedValueOnce({ ...vigente, origen: 'manual' });
    fuente.obtener.mockResolvedValueOnce({ tasa: 1245, fuente: 'x' });
    await expect(service.sincronizarBcv()).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect(repo.registrar).not.toHaveBeenCalled();
  });

  it('sincronizar BCV: con la tasa de la semilla vigente no aplica el ±50 %', async () => {
    const { service, repo, fuente } = setup();
    fuente.obtener.mockResolvedValueOnce({ tasa: 937.3539, fuente: 'x' });
    await service.sincronizarBcv();
    expect(repo.registrar).toHaveBeenCalledWith(937.3539, 'bcv', null);
  });

  it('tasa manual con salto absurdo (>50 %) se rechaza sin confirmación', async () => {
    const { service, repo } = setup();
    repo.vigente.mockResolvedValue({ ...vigente, tasa: 939, origen: 'manual' });
    await expect(service.cambiar(93.9, 'u1')).rejects.toMatchObject({
      constructor: ConflictError,
      details: { requiereConfirmacion: true },
    });
    expect(repo.registrar).not.toHaveBeenCalled();
  });

  it('salto confirmado explícitamente sí se registra', async () => {
    const { service, repo } = setup();
    repo.vigente.mockResolvedValue({ ...vigente, tasa: 939, origen: 'manual' });
    await service.cambiar(93.9, 'u1', true);
    expect(repo.registrar).toHaveBeenCalledWith(93.9, 'manual', 'u1');
  });

  it('desde la semilla el primer salto no se bloquea (no es referencia)', async () => {
    const { service, repo } = setup();
    await service.cambiar(939, 'u1');
    expect(repo.registrar).toHaveBeenCalledWith(939, 'manual', 'u1');
  });
});
