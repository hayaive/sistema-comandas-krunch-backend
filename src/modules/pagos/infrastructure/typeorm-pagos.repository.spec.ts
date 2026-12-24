import type { DataSource } from 'typeorm';
import { envelope } from '../../../shared/infrastructure/http/api-response';
import { TypeormPagosRepository } from './typeorm-pagos.repository';

describe('TypeormPagosRepository.historialVentas', () => {
  it('devuelve total real y metadata.truncado si el rango supera el tope', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ id: 'v1' }, { id: 'v2' }])
      .mockResolvedValueOnce([{ n: 1500 }]);
    const repo = new TypeormPagosRepository({ query } as unknown as DataSource);
    const r = await repo.historialVentas('2026-12-01', '2026-12-21');
    expect(r.items).toHaveLength(2);
    for (const [sql] of query.mock.calls) {
      expect(sql).toContain("estado = 'pagado'");
      expect(sql).toContain('cobrado_el >=');
      expect(sql).not.toContain('creado_el >=');
    }
    expect(r.total).toBe(1500);
    expect(envelope(200, '/ventas/historial', r).metadata).toMatchObject({
      total: 1500,
      truncado: true,
    });
  });
});
