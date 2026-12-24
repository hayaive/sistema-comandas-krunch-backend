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
  {
    id: 'a',
    nombre: 'Pepito',
    precioUsd: 6.5,
    moneda: 'usd',
    disponible: true,
    stockCantidad: null,
  },
  {
    id: 'b',
    nombre: 'Malta',
    precioUsd: 0.1,
    moneda: 'usd',
    disponible: true,
    stockCantidad: null,
  },
  {
    id: 'c',
    nombre: 'Alitas',
    precioUsd: 7,
    moneda: 'usd',
    disponible: false,
    stockCantidad: null,
  },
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
      moneda: 'usd',
      precio: 6.5,
      precioUsd: 6.5,
      precioBs: null,
      cantidad: 2,
      nota: 'sin cebolla',
    });
    expect(p.totalBs).toBeNull();
    expect(p.tasaBcv).toBeNull();
  });

  it('3 × Bs 1.000 a tasa 939: total $3.19 y Bs 3.000 coherentes', () => {
    const p = armarPedido(
      [{ platoId: 'bs', cantidad: 3, nota: '' }],
      [
        {
          id: 'bs',
          nombre: 'Empanada',
          precioUsd: 1000,
          moneda: 'bs',
          disponible: true,
          stockCantidad: null,
        },
      ],
      '',
      '',
      939,
    );
    expect(p.totalBs).toBe(3000);
    expect(p.totalUsd).toBe(3.19);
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

describe('armarPedido · moneda por plato (Elis 2026-12-14)', () => {
  const mixtos: PlatoVendible[] = [
    {
      id: 'bs',
      nombre: 'Chilena',
      precioUsd: 1000,
      moneda: 'bs',
      disponible: true,
      stockCantidad: null,
    },
    {
      id: 'usd',
      nombre: 'Malta',
      precioUsd: 1,
      moneda: 'usd',
      disponible: true,
      stockCantidad: null,
    },
  ];

  it('plato Bs 1.000 fijo a tasa 939 equivale a $1.06; plato $1 equivale a Bs 939', () => {
    const p = armarPedido(
      [
        { platoId: 'bs', cantidad: 1, nota: '' },
        { platoId: 'usd', cantidad: 1, nota: '' },
      ],
      mixtos,
      '',
      '',
      939,
    );
    expect(p.items[0]).toMatchObject({
      moneda: 'bs',
      precio: 1000,
      precioUsd: 1.06,
      precioBs: 1000,
    });
    expect(p.items[1]).toMatchObject({
      moneda: 'usd',
      precio: 1,
      precioUsd: 1,
      precioBs: 939,
    });
    expect(p.totalUsd).toBe(2.06);
    expect(p.totalBs).toBe(1939);
    expect(p.tasaBcv).toBe(939);
  });

  it('si la tasa sube a 1.000, el plato en Bs pasa a valer $1 y el de $1 pasa a Bs 1.000', () => {
    const p = armarPedido(
      [
        { platoId: 'bs', cantidad: 2, nota: '' },
        { platoId: 'usd', cantidad: 1, nota: '' },
      ],
      mixtos,
      '',
      '',
      1000,
    );
    expect(p.items[0].precioUsd).toBe(1);
    expect(p.items[1].precioBs).toBe(1000);
    expect(p.totalUsd).toBe(3);
    expect(p.totalBs).toBe(3000);
  });

  it('sin tasa, un plato en Bs no se vende; uno en $ sí (totalBs null)', () => {
    expect(() =>
      armarPedido(
        [{ platoId: 'bs', cantidad: 1, nota: '' }],
        mixtos,
        '',
        '',
        null,
      ),
    ).toThrow(ConflictError);
    const p = armarPedido(
      [{ platoId: 'usd', cantidad: 1, nota: '' }],
      mixtos,
      '',
      '',
      null,
    );
    expect(p.totalBs).toBeNull();
  });
});

describe('editarPedido', () => {
  // Vendido a 6.00; hoy el Pepito vale 6.50 en el menú.
  const actuales: ItemActual[] = [
    {
      id: 'i1',
      platoId: 'a',
      nombrePlato: 'Pepito viejo',
      moneda: 'usd',
      precio: 6,
      precioUsd: 6,
      precioBs: null,
      cantidad: 1,
    },
    {
      id: 'i2',
      platoId: 'b',
      nombrePlato: 'Malta',
      moneda: 'usd',
      precio: 0.1,
      precioUsd: 0.1,
      precioBs: null,
      cantidad: 1,
    },
  ];

  it('conserva nombre/precio copiados, agrega con el precio actual, quita lo omitido y recalcula', () => {
    const p = editarPedido(
      'cocina',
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
        moneda: 'usd',
        precio: 6,
        precioUsd: 6,
        precioBs: null,
        cantidad: 3,
        nota: 'sin salsa',
      },
      {
        platoId: 'a',
        nombrePlato: 'Pepito',
        moneda: 'usd',
        precio: 6.5,
        precioUsd: 6.5,
        precioBs: null,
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

  it('solo en «cocina»: en «cobrar», «pagado» o «anulado» → 409 con el estado', () => {
    for (const estado of ['cobrar', 'pagado', 'anulado'] as const) {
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

  it('plato borrado: mantener/bajar sí, subir cantidad no', () => {
    const actuales = [
      {
        id: 'i9',
        platoId: null,
        nombrePlato: 'Retirado',
        moneda: 'usd' as const,
        precio: 2,
        precioUsd: 2,
        precioBs: null,
        cantidad: 2,
      },
    ];
    expect(() =>
      editarPedido(
        'cocina',
        actuales,
        [{ itemId: 'i9', platoId: 'a', cantidad: 3, nota: '' }],
        platos,
        '',
        '',
      ),
    ).toThrow(ConflictError);
    const p = editarPedido(
      'cocina',
      [
        {
          id: 'i9',
          platoId: null,
          nombrePlato: 'Retirado',
          moneda: 'usd',
          precio: 2,
          precioUsd: 2,
          precioBs: null,
          cantidad: 2,
        },
      ],
      [{ itemId: 'i9', platoId: 'a', cantidad: 2, nota: '' }],
      platos,
      '',
      '',
    );
    expect(p.items[0]).toMatchObject({ platoId: null, precioUsd: 2 });
    expect(p.totalUsd).toBe(4);
  });

  it('plato en Bs que redondea a $0.00 no se vende', () => {
    expect(() =>
      armarPedido(
        [{ platoId: 'mini', cantidad: 1, nota: '' }],
        [
          {
            id: 'mini',
            nombre: 'Mini',
            precioUsd: 4.69,
            moneda: 'bs',
            disponible: true,
            stockCantidad: null,
          },
        ],
        'Ana',
        '',
        939,
      ),
    ).toThrow(InvalidInputError);
  });
});

describe('editarPedido · totalBs completo', () => {
  it('recalcula precioBs de items sin él con la tasa snapshot y totalBs suma todo', () => {
    const p = editarPedido(
      'cocina',
      [
        {
          id: 'i1',
          platoId: 'a',
          nombrePlato: 'Pepito',
          moneda: 'usd',
          precio: 6,
          precioUsd: 6,
          precioBs: null,
          cantidad: 1,
        },
      ],
      [
        { itemId: 'i1', platoId: 'a', cantidad: 1, nota: '' },
        { platoId: 'b', cantidad: 2, nota: '' },
      ],
      platos,
      'Ana',
      '',
      200, // tasa de hoy
      100, // tasa snapshot del pedido
    );
    // i1: $6 × 100 (snapshot) = Bs 600; nuevo Malta $0.10 × 200 = Bs 20 c/u.
    expect(p.items[0].precioBs).toBe(600);
    expect(p.totalBs).toBe(640);
  });

  it('sin tasa para completar, totalBs es null (nunca parcial)', () => {
    const p = editarPedido(
      'cocina',
      [
        {
          id: 'i1',
          platoId: 'a',
          nombrePlato: 'Pepito',
          moneda: 'usd',
          precio: 6,
          precioUsd: 6,
          precioBs: 600,
          cantidad: 1,
        },
        {
          id: 'i2',
          platoId: 'b',
          nombrePlato: 'Malta',
          moneda: 'usd',
          precio: 1,
          precioUsd: 1,
          precioBs: null,
          cantidad: 1,
        },
      ],
      [
        { itemId: 'i1', platoId: 'a', cantidad: 1, nota: '' },
        { itemId: 'i2', platoId: 'b', cantidad: 1, nota: '' },
      ],
      platos,
      'Ana',
      '',
      null,
      null,
    );
    expect(p.totalBs).toBeNull();
  });
});

describe('stock al armar el pedido', () => {
  const conStock = [
    {
      id: 'a',
      nombre: 'Pepito',
      precioUsd: 6.5,
      moneda: 'usd' as const,
      disponible: true,
      stockCantidad: 3,
    },
  ];

  it('suma las líneas del mismo plato: 2 + 2 con stock 3 → 409', () => {
    expect(() =>
      armarPedido(
        [
          { platoId: 'a', cantidad: 2, nota: '' },
          { platoId: 'a', cantidad: 2, nota: 'sin cebolla' },
        ],
        conStock,
        'Ana',
        '',
      ),
    ).toThrow(ConflictError);
    try {
      armarPedido([{ platoId: 'a', cantidad: 4, nota: '' }], conStock, '', '');
    } catch (e) {
      expect(e).toMatchObject({
        details: { platoId: 'a', stockCantidad: 3, solicitado: 4 },
      });
    }
  });

  it('stock exacto y sin control (null) se venden', () => {
    expect(
      armarPedido([{ platoId: 'a', cantidad: 3, nota: '' }], conStock, '', '')
        .items,
    ).toHaveLength(1);
    expect(
      armarPedido(
        [{ platoId: 'a', cantidad: 99, nota: '' }],
        [{ ...conStock[0], stockCantidad: null }],
        '',
        '',
      ).items,
    ).toHaveLength(1);
  });

  it('stock 0 → 409 de stock insuficiente', () => {
    expect(() =>
      armarPedido(
        [{ platoId: 'a', cantidad: 1, nota: '' }],
        [{ ...conStock[0], stockCantidad: 0 }],
        '',
        '',
      ),
    ).toThrow(/Stock insuficiente/);
  });

  it('editar no chequea stock en líneas nuevas: manda la diferencia neta', () => {
    const p = editarPedido(
      'cocina',
      [
        {
          id: 'i1',
          platoId: 'a',
          nombrePlato: 'Pepito',
          moneda: 'usd',
          precio: 6.5,
          precioUsd: 6.5,
          precioBs: null,
          cantidad: 2,
        },
      ],
      [
        { itemId: 'i1', platoId: 'a', cantidad: 1, nota: '' },
        { platoId: 'a', cantidad: 2, nota: '' },
      ],
      [{ ...conStock[0], stockCantidad: 0 }],
      'Ana',
      '',
    );
    expect(p.items).toHaveLength(2);
  });
});
