import { TasaService } from './tasa.service';

describe('TasaService.cambiar', () => {
  const vigente = {
    id: 't1',
    tasa: 124.5,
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
    return {
      repo,
      service: new TasaService(repo),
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
    expect(repo.registrar).toHaveBeenCalledWith(130, 'u1');
    expect(r.cambiada).toBe(true);
  });
});
