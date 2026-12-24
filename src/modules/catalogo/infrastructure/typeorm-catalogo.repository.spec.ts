import type { DataSource } from 'typeorm';
import { ConflictError } from '../../../shared/domain/errors';
import { TypeormCatalogoRepository } from './typeorm-catalogo.repository';

const platoEntity = {
  id: 'a',
  nombre: 'Pepito',
  categoriaId: 'c1',
  precioUsd: 6.5,
  moneda: 'usd',
  fotoUrl: '',
  disponible: true,
  enTv: true,
  orden: 0,
  stockCantidad: 5,
  creadoEl: new Date(),
};

/** DataSource falso: transacción inmediata y SQL respondido por patrón. */
function fakeDb(respuestas: (sql: string) => unknown[]) {
  const query = jest.fn((sql: string) => Promise.resolve(respuestas(sql)));
  const manager = {
    query,
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    getRepository: () => ({
      findOneBy: jest.fn().mockResolvedValue({ ...platoEntity }),
      existsBy: jest.fn().mockResolvedValue(true),
    }),
  };
  const db = {
    query,
    transaction: jest.fn((cb: (m: typeof manager) => Promise<unknown>) =>
      cb(manager),
    ),
    getRepository: () => ({
      findOneBy: jest.fn().mockResolvedValue({ ...platoEntity }),
      existsBy: jest.fn().mockResolvedValue(true),
    }),
  };
  return {
    query,
    manager,
    repo: new TypeormCatalogoRepository(db as unknown as DataSource),
  };
}

const movimientos = (query: jest.Mock) =>
  (query.mock.calls as [string, unknown[]][])
    .filter(([sql]) => sql.includes('INSERT INTO stock_movimientos'))
    .map(([, params]) => params);

describe('TypeormCatalogoRepository · stock', () => {
  it('ajuste atómico suma, registra movimiento y devuelve plato + movimiento', async () => {
    const { query, repo } = fakeDb((sql) => {
      if (sql.includes('UPDATE platos'))
        return [{ nombre: 'Pepito', stockCantidad: 15 }];
      if (sql.includes('INSERT INTO stock_movimientos')) return [{ id: 'm1' }];
      if (sql.includes('FROM stock_movimientos'))
        return [
          {
            id: 'm1',
            platoId: 'a',
            delta: 10,
            saldoResultante: 15,
            motivo: 'llegó mercancía',
            pedidoId: null,
            usuarioId: 'u1',
            usuarioNombre: 'Admin',
            creadoEl: new Date(),
          },
        ];
      return [];
    });
    const r = await repo.ajustarStock('a', 10, 'llegó mercancía', 'u1');
    expect(r?.plato.stockCantidad).toBe(5); // entidad falsa; manda el saldo del movimiento
    expect(r?.movimiento).toMatchObject({
      delta: 10,
      saldoResultante: 15,
      motivo: 'llegó mercancía',
    });
    expect(movimientos(query)).toEqual([
      ['a', 10, 15, 'llegó mercancía', null, 'u1'],
    ]);
    const sql = (query.mock.calls as [string][])[0][0];
    expect(sql).toContain('stock_cantidad + $2 >= 0');
  });

  it('ajuste que dejaría negativo → 409 sin movimiento', async () => {
    const { query, repo } = fakeDb((sql) => {
      if (sql.includes('UPDATE platos')) return [];
      if (sql.includes('FROM platos'))
        return [{ nombre: 'Pepito', stockCantidad: 3 }];
      return [];
    });
    await expect(
      repo.ajustarStock('a', -5, 'merma', 'u1'),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(movimientos(query)).toEqual([]);
  });

  it('ajuste sin control de stock → 409; plato inexistente → null', async () => {
    const sinControl = fakeDb((sql) =>
      sql.includes('FROM platos')
        ? [{ nombre: 'Pepito', stockCantidad: null }]
        : [],
    );
    await expect(
      sinControl.repo.ajustarStock('a', 5, 'conteo', 'u1'),
    ).rejects.toThrow(/no tiene control de stock/);

    const inexistente = fakeDb(() => []);
    await expect(
      inexistente.repo.ajustarStock('zz', 5, 'conteo', 'u1'),
    ).resolves.toBeNull();
  });

  it('editar stockCantidad deja movimiento «ajuste» con la diferencia', async () => {
    const { query, repo } = fakeDb((sql) => {
      if (sql.includes('FOR UPDATE')) return [{ stockCantidad: 5 }];
      if (sql.includes('INSERT INTO stock_movimientos')) return [{ id: 'm1' }];
      if (sql.includes('FROM stock_movimientos')) return [{ id: 'm1' }];
      return [];
    });
    await repo.actualizarPlato('a', { stockCantidad: 8 }, 'u1');
    expect(movimientos(query)).toEqual([['a', 3, 8, 'ajuste', null, 'u1']]);
  });

  it('desactivar el control (null) registra la salida completa', async () => {
    const { query, repo } = fakeDb((sql) => {
      if (sql.includes('FOR UPDATE')) return [{ stockCantidad: 5 }];
      if (sql.includes('INSERT INTO stock_movimientos')) return [{ id: 'm1' }];
      if (sql.includes('FROM stock_movimientos')) return [{ id: 'm1' }];
      return [];
    });
    await repo.actualizarPlato('a', { stockCantidad: null }, 'u1');
    expect(movimientos(query)).toEqual([['a', -5, 0, 'ajuste', null, 'u1']]);
  });

  it('historial: últimos movimientos por numero descendente con límite', async () => {
    const { query, repo } = fakeDb((sql) =>
      sql.includes('FROM stock_movimientos')
        ? [{ id: 'm2' }, { id: 'm1' }]
        : [],
    );
    const historial = await repo.historialStock('a', 50);
    expect(historial).toHaveLength(2);
    const [sql, params] = (query.mock.calls as [string, unknown[]][]).find(
      ([s]) => s.includes('FROM stock_movimientos'),
    )!;
    expect(sql).toContain('ORDER BY m.numero DESC');
    expect(params).toEqual(['a', 50]);
  });
});
