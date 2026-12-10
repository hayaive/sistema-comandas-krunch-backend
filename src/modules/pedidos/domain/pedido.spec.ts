import {
  ConflictError,
  InvalidInputError,
  NotFoundError,
} from '../../../shared/domain/errors';
import {
  armarPedido,
  editarPedido,
  type ItemActual,
  type PlatoVendible,
} from './pedido';

const platos: PlatoVendible[] = [
  { id: 'a', nombre: 'Pepito', precioUsd: 6.5, disponible: true },
  { id: 'b', nombre: 'Malta', precioUsd: 0.1, disponible: true },
  { id: 'c', nombre: 'Alitas', precioUsd: 7, disponible: false },
];

describe('armarPedido', () => {
  it('copia nombre/precio, suma en centavos y es «mostrador» sin referencia', () => {
    const p = armarPedido(
      [
        { platoId: 'a', cantidad: 2, nota: ' sin cebolla ' },
        { platoId: 'b', cantidad: 3, nota: '' },
      ],
      platos,
      '  ',
      '',
    );
    expect(p.totalUsd).toBe(13.3); // 0.1 * 3 sin errores de coma flotante
    expect(p.tipo).toBe('mostrador');
    expect(p.items[0]).toEqual({
      platoId: 'a',
      nombrePlato: 'Pepito',
      precioUsd: 6.5,
      cantidad: 2,
      nota: 'sin cebolla',
    });
  });

  it('con referencia es «para llevar»', () => {
    expect(
      armarPedido(
        [{ platoId: 'a', cantidad: 1, nota: '' }],
        platos,
        ' Ana ',
        '',
      ).tipo,
    ).toBe('para llevar');
  });

  it('rechaza carrito vacío, platos inexistentes y no disponibles', () => {
    expect(() => armarPedido([], platos, '', '')).toThrow(InvalidInputError);
    expect(() =>
      armarPedido([{ platoId: 'x', cantidad: 1, nota: '' }], platos, '', ''),
    ).toThrow(NotFoundError);
    expect(() =>
      armarPedido([{ platoId: 'c', cantidad: 1, nota: '' }], platos, '', ''),
    ).toThrow(ConflictError);
  });
});

describe('editarPedido', () => {
  // Vendido a 6.00; hoy el Pepito vale 6.50 en el menú.
  const actuales: ItemActual[] = [
    { id: 'i1', platoId: 'a', nombrePlato: 'Pepito viejo', precioUsd: 6 },
    { id: 'i2', platoId: 'b', nombrePlato: 'Malta', precioUsd: 0.1 },
  ];

  it('conserva nombre/precio copiados, agrega con el precio actual, quita lo omitido y recalcula', () => {
    const p = editarPedido(
      'cobrar',
      actuales,
      [
        { itemId: 'i1', platoId: 'a', cantidad: 3, nota: ' sin salsa ' },
        { platoId: 'a', cantidad: 1, nota: '' },
      ],
      platos,
      ' Mesa 2 ',
      '',
    );
    expect(p.items).toEqual([
      {
        id: 'i1',
        platoId: 'a',
        nombrePlato: 'Pepito viejo',
        precioUsd: 6,
        cantidad: 3,
        nota: 'sin salsa',
      },
      {
        platoId: 'a',
        nombrePlato: 'Pepito',
        precioUsd: 6.5,
        cantidad: 1,
        nota: '',
      },
    ]);
    expect(p.totalUsd).toBe(24.5);
    expect(p).toMatchObject({ tipo: 'para llevar', referencia: 'Mesa 2' });
  });

  it('suma en centavos y sin referencia vuelve a «mostrador»', () => {
    const p = editarPedido(
      'cocina',
      actuales,
      [{ itemId: 'i2', platoId: 'b', cantidad: 3, nota: '' }],
      platos,
      '',
      '',
    );
    expect(p.totalUsd).toBe(0.3);
    expect(p.tipo).toBe('mostrador');
  });

  it('solo en «cocina» o «cobrar»: si no, 409 con el estado', () => {
    for (const estado of ['pagado', 'anulado'] as const) {
      expect(() =>
        editarPedido(
          estado,
          actuales,
          [{ itemId: 'i1', platoId: 'a', cantidad: 1, nota: '' }],
          platos,
          '',
          '',
        ),
      ).toThrow(
        expect.objectContaining({
          constructor: ConflictError,
          details: { estado },
        }) as Error,
      );
    }
  });

  it('rechaza vacío, item ajeno o repetido, cambio de plato y platos nuevos no vendibles', () => {
    const editar = (l: Parameters<typeof editarPedido>[2]) =>
      editarPedido('cocina', actuales, l, platos, '', '');
    expect(() => editar([])).toThrow(InvalidInputError);
    expect(() =>
      editar([{ itemId: 'zz', platoId: 'a', cantidad: 1, nota: '' }]),
    ).toThrow(NotFoundError);
    expect(() =>
      editar([
        { itemId: 'i1', platoId: 'a', cantidad: 1, nota: '' },
        { itemId: 'i1', platoId: 'a', cantidad: 2, nota: '' },
      ]),
    ).toThrow(InvalidInputError);
    expect(() =>
      editar([{ itemId: 'i1', platoId: 'b', cantidad: 1, nota: '' }]),
    ).toThrow(InvalidInputError);
    expect(() => editar([{ platoId: 'c', cantidad: 1, nota: '' }])).toThrow(
      ConflictError,
    );
    expect(() => editar([{ platoId: 'x', cantidad: 1, nota: '' }])).toThrow(
      NotFoundError,
    );
  });

  it('un item cuyo plato se borró (plato_id null) se puede seguir editando', () => {
    const p = editarPedido(
      'cocina',
      [{ id: 'i9', platoId: null, nombrePlato: 'Retirado', precioUsd: 2 }],
      [{ itemId: 'i9', platoId: 'a', cantidad: 2, nota: '' }],
      platos,
      '',
      '',
    );
    expect(p.items[0]).toMatchObject({ platoId: null, precioUsd: 2 });
    expect(p.totalUsd).toBe(4);
  });
});
