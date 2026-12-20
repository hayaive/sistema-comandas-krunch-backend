import type { DataSource } from 'typeorm';
import { TypeormPedidosRepository } from './typeorm-pedidos.repository';

describe('TypeormPedidosRepository', () => {
  it('listar: la vista usa LATERAL LIMIT 1 (no duplica pedidos con cobro mixto)', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ id: 'p1', pagos: [{ id: 'a' }, { id: 'b' }] }])
      .mockResolvedValueOnce([{ n: 1 }]);
    const repo = new TypeormPedidosRepository({
      query,
    } as unknown as DataSource);
    const page = await repo.listar({ page: 1, limit: 20 }, {});
    const sql = (query.mock.calls as unknown[][])[0][0] as string;
    expect(sql).toContain('LEFT JOIN LATERAL');
    expect(sql).toContain('LIMIT 1');
    expect(sql).not.toContain('LEFT JOIN pagos pg ON pg.pedido_id = p.id');
    expect(page.total).toBe(1);
    expect(page.items).toHaveLength(1);
  });

  it('crear con clave ya usada devuelve el pedido previo sin insertar', async () => {
    const query = jest.fn().mockResolvedValue([{ id: 'previo' }]);
    const transaction = jest.fn();
    const repo = new TypeormPedidosRepository({
      query,
      transaction,
    } as unknown as DataSource);
    const id = await repo.crear(
      {
        tipo: 'para llevar',
        referencia: 'Ana',
        notaGeneral: '',
        totalUsd: 5,
        totalBs: null,
        tasaBcv: null,
        items: [],
      },
      'u1',
      'clave-12345678',
    );
    expect(id).toBe('previo');
    expect(transaction).not.toHaveBeenCalled();
  });
});
