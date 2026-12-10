import { ConflictError } from '../../../shared/domain/errors';
import {
  asegurarSinPendientes,
  calcularCierre,
  ticketPromedio,
} from './cierre';

describe('cierre del día', () => {
  it('agrupa por método y suma en centavos', () => {
    const r = calcularCierre([
      { metodo: 'Efectivo $', moneda: 'usd', montoUsd: 0.1, montoBs: null },
      { metodo: 'Pago móvil', moneda: 'bs', montoUsd: 6.5, montoBs: 809.25 },
      { metodo: 'Efectivo $', moneda: 'usd', montoUsd: 0.2, montoBs: null },
      { metodo: 'Pago móvil', moneda: 'bs', montoUsd: 3, montoBs: 373.5 },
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
