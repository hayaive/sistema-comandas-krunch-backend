import {
  ConflictError,
  InvalidInputError,
  NotFoundError,
} from '../../../shared/domain/errors';
import { armarPedido, type PlatoVendible } from './pedido';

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
