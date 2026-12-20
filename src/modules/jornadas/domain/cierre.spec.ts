import { ConflictError } from '../../../shared/domain/errors';
import {
  asegurarSinPendientes,
  calcularCierre,
  ticketPromedio,
} from './cierre';

describe('cierre del día', () => {
  it('agrupa por método y suma en centavos', () => {
    const r = calcularCierre([
      {
        pedidoId: 'p1',
        metodo: 'Efectivo $',
        moneda: 'usd',
        montoUsd: 0.1,
        montoBs: null,
        vueltoUsd: 0,
        vueltoBs: null,
      },
      {
        pedidoId: 'p2',
        metodo: 'Pago móvil',
        moneda: 'bs',
        montoUsd: 6.5,
        montoBs: 809.25,
        vueltoUsd: 0,
        vueltoBs: null,
      },
      {
        pedidoId: 'p3',
        metodo: 'Efectivo $',
        moneda: 'usd',
        montoUsd: 0.2,
        montoBs: null,
        vueltoUsd: 0,
        vueltoBs: null,
      },
      {
        pedidoId: 'p4',
        metodo: 'Pago móvil',
        moneda: 'bs',
        montoUsd: 3,
        montoBs: 373.5,
        vueltoUsd: 0,
        vueltoBs: null,
      },
    ]);
    expect(r.totalUsd).toBe(9.8);
    expect(r.numPedidos).toBe(4);
    expect(r.desglose).toEqual([
      {
        metodo: 'Pago móvil',
        moneda: 'bs',
        cantidad: 2,
        montoUsd: 9.5,
        montoBs: 1182.75,
      },
      {
        metodo: 'Efectivo $',
        moneda: 'usd',
        cantidad: 2,
        montoUsd: 0.3,
        montoBs: 0,
      },
    ]);
  });

  it('el vuelto no es ingreso: el cierre suma el neto por método', () => {
    const r = calcularCierre([
      // Recibió $20 por un pedido de $13: neto $13, vuelto $7.
      {
        pedidoId: 'p7',
        metodo: 'Efectivo $',
        moneda: 'usd',
        montoUsd: 20,
        montoBs: null,
        vueltoUsd: 7,
        vueltoBs: 871.5,
      },
      // Pago móvil: recibió el equivalente a $10 por $6.50; vuelto $3.50 en Bs.
      {
        pedidoId: 'p8',
        metodo: 'Pago móvil',
        moneda: 'bs',
        montoUsd: 10,
        montoBs: 1245,
        vueltoUsd: 3.5,
        vueltoBs: 435.75,
      },
    ]);
    expect(r.totalUsd).toBe(19.5);
    expect(r.desglose).toEqual([
      {
        metodo: 'Efectivo $',
        moneda: 'usd',
        cantidad: 1,
        montoUsd: 13,
        montoBs: 0,
      },
      {
        metodo: 'Pago móvil',
        moneda: 'bs',
        cantidad: 1,
        montoUsd: 6.5,
        montoBs: 809.25,
      },
    ]);
  });

  it('cobro mixto: numPedidos cuenta pedidos únicos, no partes de pago', () => {
    // 2 pedidos de $10; uno mixto ($6 efectivo + $4 pago móvil).
    const r = calcularCierre([
      {
        pedidoId: 'a',
        metodo: 'Efectivo $',
        moneda: 'usd',
        montoUsd: 10,
        montoBs: null,
        vueltoUsd: 0,
        vueltoBs: null,
      },
      {
        pedidoId: 'b',
        metodo: 'Efectivo $',
        moneda: 'usd',
        montoUsd: 6,
        montoBs: null,
        vueltoUsd: 0,
        vueltoBs: null,
      },
      {
        pedidoId: 'b',
        metodo: 'Pago móvil',
        moneda: 'bs',
        montoUsd: 4,
        montoBs: 3756,
        vueltoUsd: 0,
        vueltoBs: null,
      },
    ]);
    expect(r.totalUsd).toBe(20);
    expect(r.numPedidos).toBe(2);
    expect(ticketPromedio(r.totalUsd, r.numPedidos)).toBe(10);
  });

  it('jornada sin cobros: todo en cero', () => {
    expect(calcularCierre([])).toEqual({
      totalUsd: 0,
      numPedidos: 0,
      desglose: [],
    });
    expect(ticketPromedio(0, 0)).toBe(0);
  });

  it('rechaza el cierre con pedidos pendientes', () => {
    expect(() => asegurarSinPendientes(3)).toThrow(ConflictError);
    expect(() => asegurarSinPendientes(0)).not.toThrow();
  });
});
