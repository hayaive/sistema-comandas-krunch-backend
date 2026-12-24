import { InvalidInputError } from '../../../shared/domain/errors';
import {
  normalizarPerfiles,
  perfilesPorDefecto,
  validarSecciones,
} from './configuracion';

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

describe('perfiles TV', () => {
  const raiz = {
    plantilla: 'grid' as const,
    titulo: 'MENÚ',
    mostrarPrecios: true,
    incluirPedidosListos: true,
    segundosPorPantalla: 9,
  };

  it('por defecto tv1 conserva la raíz (grid) y tv2 nace menu', () => {
    const perfiles = perfilesPorDefecto(raiz);
    expect(perfiles[0]).toMatchObject({
      id: 'tv1',
      plantilla: 'grid',
      seccionIds: [],
    });
    expect(perfiles[1]).toMatchObject({
      id: 'tv2',
      plantilla: 'menu',
      titulo: 'MENÚ',
      segundosPorPantalla: 9,
    });
  });

  it('jsonb vacío o inválido → perfiles por defecto', () => {
    expect(normalizarPerfiles([], raiz)).toEqual(perfilesPorDefecto(raiz));
    expect(normalizarPerfiles(null, raiz)).toEqual(perfilesPorDefecto(raiz));
    expect(normalizarPerfiles('basura', raiz)).toEqual(
      perfilesPorDefecto(raiz),
    );
  });

  it('tv1 espeja la raíz aunque el jsonb diga otra cosa; tv2 se respeta', () => {
    const perfiles = normalizarPerfiles(
      [
        {
          id: 'tv1',
          nombre: 'Principal',
          plantilla: 'foto',
          titulo: 'VIEJO',
          mostrarPrecios: false,
          incluirPedidosListos: false,
          segundosPorPantalla: 30,
        },
        {
          id: 'tv2',
          nombre: 'Pared',
          plantilla: 'destacado',
          titulo: 'PROMOS',
          mostrarPrecios: false,
          incluirPedidosListos: false,
          segundosPorPantalla: 2,
        },
      ],
      raiz,
    );
    expect(perfiles[0]).toMatchObject({
      nombre: 'Principal',
      plantilla: 'grid',
      titulo: 'MENÚ',
      segundosPorPantalla: 9,
    });
    /* Sin seccionIds guardado (perfil viejo): vacío = todas. */
    expect(perfiles[0].seccionIds).toEqual([]);
    expect(perfiles[1].seccionIds).toEqual([]);
    /* segundos < 3 guardado a mano: cae al valor por defecto. */
    expect(perfiles[1]).toMatchObject({
      nombre: 'Pared',
      plantilla: 'destacado',
      segundosPorPantalla: 9,
    });
  });
});
