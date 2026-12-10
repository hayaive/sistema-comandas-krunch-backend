import type { Cartelera } from '../domain/configuracion';
import { ConfiguracionService } from './configuracion.service';
import type { ConfiguracionRepository } from './configuracion.repository';

const cartelera: Cartelera = {
  tvActiva: true,
  plantilla: 'grid',
  titulo: 'MENÚ',
  mostrarPrecios: false,
  incluirPedidosListos: true,
  segundosPorPantalla: 9,
  secciones: [],
};

function setup(c: Cartelera) {
  const repo = {
    negocio: jest.fn().mockResolvedValue({ nombreNegocio: 'Krunch' }),
    cartelera: jest.fn().mockResolvedValue(c),
    seccionesConPlatos: jest.fn().mockResolvedValue([]),
    tasaVigente: jest.fn().mockResolvedValue(124.5),
    pedidosVivos: jest.fn().mockResolvedValue([
      { numeroDia: 3, estado: 'cocina' },
      { numeroDia: 1, estado: 'cobrar' },
    ]),
  };
  return {
    repo,
    service: new ConfiguracionService(
      repo as unknown as ConfiguracionRepository,
    ),
  };
}

describe('vista TV pública', () => {
  it('TV apagada: solo el nombre del negocio', async () => {
    const { service, repo } = setup({ ...cartelera, tvActiva: false });
    await expect(service.vistaTv()).resolves.toEqual({
      activa: false,
      nombreNegocio: 'Krunch',
    });
    expect(repo.seccionesConPlatos).not.toHaveBeenCalled();
  });

  it('separa pedidos en cocina y listos, sin tasa si no se muestran precios', async () => {
    const { service, repo } = setup(cartelera);
    const vista = await service.vistaTv();
    expect(vista).toMatchObject({
      activa: true,
      tasaBcv: null,
      pedidos: { enCocina: [3], listos: [1] },
    });
    expect(repo.tasaVigente).not.toHaveBeenCalled();
  });
});
