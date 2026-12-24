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

describe('stock en pedidos (transacción)', () => {
  const pedido = {
    tipo: 'para llevar' as const,
    referencia: 'Ana',
    notaGeneral: '',
    totalUsd: 13,
    totalBs: null,
    tasaBcv: null,
    items: [
      {
        platoId: 'a',
        nombrePlato: 'Pepito',
        moneda: 'usd' as const,
        precio: 6.5,
        precioUsd: 6.5,
        precioBs: null,
        cantidad: 2,
        nota: '',
      },
    ],
  };

  /** Manager falso: responde según el SQL y registra cada llamada. */
  function fakeDb(respuestas: (sql: string) => unknown[]) {
    const query = jest.fn((sql: string) => Promise.resolve(respuestas(sql)));
    const transaction = jest.fn(
      (cb: (m: { query: typeof query }) => Promise<unknown>) => cb({ query }),
    );
    return {
      query,
      repo: new TypeormPedidosRepository({
        query,
        transaction,
      } as unknown as DataSource),
    };
  }

  const movimientos = (query: jest.Mock) =>
    (query.mock.calls as [string, unknown[]][])
      .filter(([sql]) => sql.includes('INSERT INTO stock_movimientos'))
      .map(([, params]) => params);

  it('crear descuenta el stock y deja movimiento «venta»', async () => {
    const { query, repo } = fakeDb((sql) => {
      if (sql.includes('UPDATE jornadas')) return [{ id: 'j1', numero: 1 }];
      if (sql.includes('INSERT INTO pedidos')) return [{ id: 'p1' }];
      if (sql.includes('UPDATE platos'))
        return [{ nombre: 'Pepito', stockCantidad: 3 }];
      return [];
    });
    await expect(repo.crear(pedido, 'u1')).resolves.toBe('p1');
    /* plato, delta, saldo, motivo, pedido, usuario */
    expect(movimientos(query)).toEqual([['a', -2, 3, 'venta', 'p1', 'u1']]);
    const sqlStock = (query.mock.calls as [string][]).find(([sql]) =>
      sql.includes('UPDATE platos'),
    )![0];
    expect(sqlStock).toContain('stock_cantidad + $2 >= 0');
  });

  it('crear sin stock suficiente → 409 y sin movimiento', async () => {
    const { query, repo } = fakeDb((sql) => {
      if (sql.includes('UPDATE jornadas')) return [{ id: 'j1', numero: 1 }];
      if (sql.includes('INSERT INTO pedidos')) return [{ id: 'p1' }];
      if (sql.includes('UPDATE platos')) return [];
      if (sql.includes('FROM platos'))
        return [{ nombre: 'Pepito', stockCantidad: 1 }];
      return [];
    });
    await expect(repo.crear(pedido, 'u1')).rejects.toMatchObject({
      details: { platoId: 'a', stockCantidad: 1, solicitado: 2 },
    });
    expect(movimientos(query)).toEqual([]);
  });

  it('crear con plato sin control (stock null) no deja movimiento', async () => {
    const { query, repo } = fakeDb((sql) => {
      if (sql.includes('UPDATE jornadas')) return [{ id: 'j1', numero: 1 }];
      if (sql.includes('INSERT INTO pedidos')) return [{ id: 'p1' }];
      if (sql.includes('UPDATE platos')) return [];
      if (sql.includes('FROM platos'))
        return [{ nombre: 'Pepito', stockCantidad: null }];
      return [];
    });
    await expect(repo.crear(pedido, 'u1')).resolves.toBe('p1');
    expect(movimientos(query)).toEqual([]);
  });

  it('anular devuelve el stock una sola vez (segunda anulación no mueve)', async () => {
    let estado = 'cocina';
    const { query, repo } = fakeDb((sql) => {
      if (sql.includes('FROM pedidos WHERE id')) return [{ estado }];
      if (sql.includes('FROM pedido_items'))
        return [{ platoId: 'a', cantidad: 2 }];
      if (sql.includes('FROM stock_movimientos')) return [{ neto: -2 }];
      if (sql.includes('UPDATE platos'))
        return [{ nombre: 'Pepito', stockCantidad: 5 }];
      return [];
    });
    await expect(repo.anular('p1', 'u1', 'error', false)).resolves.toBe(true);
    expect(movimientos(query)).toEqual([['a', 2, 5, 'anulacion', 'p1', 'u1']]);
    estado = 'anulado';
    await expect(repo.anular('p1', 'u1', 'error', false)).resolves.toBe(false);
    expect(movimientos(query)).toHaveLength(1);
  });

  it('editar mueve el stock por la diferencia neta (1 → 3 descuenta 2)', async () => {
    const { query, repo } = fakeDb((sql) => {
      if (sql.includes('FROM pedidos WHERE id'))
        return [{ estado: 'cocina', tasaBcv: null, tomadoPorId: 'u1' }];
      if (sql.includes('FROM pedido_items'))
        return [
          {
            id: 'i1',
            platoId: 'a',
            nombrePlato: 'Pepito',
            moneda: 'usd',
            precio: 6.5,
            precioUsd: 6.5,
            precioBs: null,
            cantidad: 1,
          },
        ];
      if (sql.includes('UPDATE platos'))
        return [{ nombre: 'Pepito', stockCantidad: 8 }];
      return [];
    });
    const ok = await repo.editar('p1', 'u1', () => ({
      tipo: 'para llevar',
      referencia: 'Ana',
      notaGeneral: '',
      totalUsd: 19.5,
      totalBs: null,
      tasaBcv: null,
      items: [
        {
          id: 'i1',
          platoId: 'a',
          nombrePlato: 'Pepito',
          moneda: 'usd',
          precio: 6.5,
          precioUsd: 6.5,
          precioBs: null,
          cantidad: 3,
          nota: '',
        },
      ],
    }));
    expect(ok).toBe(true);
    expect(movimientos(query)).toEqual([['a', -2, 8, 'edicion', 'p1', 'u1']]);
  });
});

describe('stock en pedidos · auditoría 2026-12-24', () => {
  function fakeDb(respuestas: (sql: string) => unknown[]) {
    const query = jest.fn((sql: string) => Promise.resolve(respuestas(sql)));
    const transaction = jest.fn(
      (cb: (m: { query: typeof query }) => Promise<unknown>) => cb({ query }),
    );
    return {
      query,
      repo: new TypeormPedidosRepository({
        query,
        transaction,
      } as unknown as DataSource),
    };
  }
  const movimientos = (query: jest.Mock) =>
    (query.mock.calls as [string, unknown[]][])
      .filter(([sql]) => sql.includes('INSERT INTO stock_movimientos'))
      .map(([, params]) => params);

  it('anular un pedido vendido SIN control (control activado después) no inventa stock', async () => {
    const { query, repo } = fakeDb((sql) => {
      if (sql.includes('jornada_id')) return [{ jornadaId: 'j1' }];
      if (sql.includes('FROM pedidos WHERE id')) return [{ estado: 'cocina' }];
      if (sql.includes('FROM pedido_items'))
        return [{ platoId: 'a', cantidad: 3 }];
      if (sql.includes('FROM stock_movimientos')) return [{ neto: 0 }];
      if (sql.includes('UPDATE platos'))
        return [{ nombre: 'Pepito', stockCantidad: 13 }];
      return [];
    });
    await expect(repo.anular('p1', 'u1', 'error', false)).resolves.toBe(true);
    expect(movimientos(query)).toEqual([]);
    expect(
      (query.mock.calls as [string][]).some(([sql]) =>
        sql.includes('UPDATE platos'),
      ),
    ).toBe(false);
  });

  it('la devolución se topa en lo descontado neto por ese pedido', async () => {
    const { query, repo } = fakeDb((sql) => {
      if (sql.includes('jornada_id')) return [{ jornadaId: 'j1' }];
      if (sql.includes('FROM pedidos WHERE id')) return [{ estado: 'cocina' }];
      if (sql.includes('FROM pedido_items'))
        return [{ platoId: 'a', cantidad: 4 }];
      /* Vendió 2 sin control y 2 con control: solo vuelven 2. */
      if (sql.includes('FROM stock_movimientos')) return [{ neto: -2 }];
      if (sql.includes('UPDATE platos'))
        return [{ nombre: 'Pepito', stockCantidad: 7 }];
      return [];
    });
    await expect(repo.anular('p1', 'u1', 'error', false)).resolves.toBe(true);
    expect(movimientos(query)).toEqual([['a', 2, 7, 'anulacion', 'p1', 'u1']]);
  });

  it('anular/editar bloquean la jornada (FOR SHARE) antes que el pedido: sin interbloqueo con crear', async () => {
    const { query, repo } = fakeDb((sql) => {
      if (sql.includes('jornada_id')) return [{ jornadaId: 'j1' }];
      if (sql.includes('FROM pedidos WHERE id'))
        return [{ estado: 'anulado', tasaBcv: null, tomadoPorId: 'u1' }];
      return [];
    });
    await repo.anular('p1', 'u1', 'error', false);
    const sqls = (query.mock.calls as [string][]).map(([sql]) => sql);
    const iJornada = sqls.findIndex((sql) =>
      sql.includes('FROM jornadas WHERE id = $1 FOR SHARE'),
    );
    const iPedido = sqls.findIndex((sql) =>
      sql.includes('FROM pedidos WHERE id = $1 FOR UPDATE'),
    );
    expect(iJornada).toBeGreaterThanOrEqual(0);
    expect(iPedido).toBeGreaterThan(iJornada);
  });
});
