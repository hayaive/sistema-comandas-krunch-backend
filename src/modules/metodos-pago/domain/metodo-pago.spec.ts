import { InvalidInputError } from '../../../shared/domain/errors';
import { claveDesdeNombre } from './metodo-pago';

describe('claveDesdeNombre', () => {
  it('quita acentos y símbolos', () => {
    expect(claveDesdeNombre('Pago móvil')).toBe('pago_movil');
    expect(claveDesdeNombre('  Efectivo $ ')).toBe('efectivo');
    expect(claveDesdeNombre('Zelle / Binance')).toBe('zelle_binance');
  });

  it('sin letras → error', () => {
    expect(() => claveDesdeNombre('123 $')).toThrow(InvalidInputError);
  });
});
