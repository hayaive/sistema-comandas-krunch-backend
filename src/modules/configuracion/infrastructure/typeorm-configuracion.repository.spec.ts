import type { DataSource } from 'typeorm';
import { TypeormConfiguracionRepository } from './typeorm-configuracion.repository';

function fakeDb(perfiles: unknown) {
  const query = jest.fn(() => Promise.resolve([] as unknown[]));
  const db = {
    query,
    getRepository: () => ({
      findOneByOrFail: jest.fn().mockResolvedValue({
        id: true,
        nombreNegocio: 'Krunch',
        datosTicket: '',
        ticketAnchoMm: 80,
        zonaHoraria: 'America/Caracas',
        tvActiva: true,
        plantilla: 'grid',
        titulo: 'MENÚ',
        mostrarPrecios: true,
        incluirPedidosListos: true,
        segundosPorPantalla: 9,
        perfiles,
      }),
    }),
  };
  return {
    query,
    repo: new TypeormConfiguracionRepository(db as unknown as DataSource),
  };
}

describe('TypeormConfiguracionRepository · perfiles TV', () => {
  it('cartelera sin perfiles guardados: tv1 = raíz (grid), tv2 = menu', async () => {
    const { repo } = fakeDb([]);
    const cartelera = await repo.cartelera();
    expect(cartelera.perfiles).toHaveLength(2);
    expect(cartelera.perfiles[0]).toMatchObject({
      id: 'tv1',
      plantilla: 'grid',
      titulo: 'MENÚ',
    });
    expect(cartelera.perfiles[1]).toMatchObject({
      id: 'tv2',
      plantilla: 'menu',
    });
    /* La raíz sigue espejando tv1 para clientes viejos. */
    expect(cartelera.plantilla).toBe('grid');
  });

  it('secciones TV: stock 0 sale no disponible con su stock en el payload', async () => {
    const { query, repo } = fakeDb([]);
    await repo.seccionesConPlatos();
    const sql = (query.mock.calls as [string][])[0][0];
    expect(sql).toContain('p.stock_cantidad IS NULL OR p.stock_cantidad > 0');
    expect(sql).toContain("'stockCantidad', p.stock_cantidad");
    expect(sql).toContain("'agotadoPorStock'");
  });
});
