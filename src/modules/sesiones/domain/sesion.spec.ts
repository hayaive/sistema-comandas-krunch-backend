import { InvalidInputError } from '../../../shared/domain/errors';
import { validarRango } from './sesion';

describe('validarRango', () => {
  it('acepta rangos válidos, incluido un solo día', () => {
    expect(() => validarRango('2026-12-01', '2026-12-09')).not.toThrow();
    expect(() => validarRango('2026-12-09', '2026-12-09')).not.toThrow();
  });

  it('rechaza desde > hasta y rangos de más de 366 días', () => {
    expect(() => validarRango('2026-12-10', '2026-12-09')).toThrow(
      InvalidInputError,
    );
    expect(() => validarRango('2024-01-01', '2026-01-01')).toThrow(
      InvalidInputError,
    );
  });
});
