import { InvalidInputError } from '../../../shared/domain/errors';
import { validarSecciones } from './configuracion';

describe('validarSecciones', () => {
  it('devuelve los platos que quedan en la cartelera', () => {
    expect(
      validarSecciones([
        { titulo: 'Comidas', platoIds: ['a', 'b'] },
        { titulo: 'Bebidas', platoIds: ['c'] },
      ]),
    ).toEqual(['a', 'b', 'c']);
  });

  it('un plato no puede estar en dos secciones', () => {
    expect(() =>
      validarSecciones([
        { titulo: 'A', platoIds: ['a'] },
        { titulo: 'B', platoIds: ['a'] },
      ]),
    ).toThrow(InvalidInputError);
  });
});
