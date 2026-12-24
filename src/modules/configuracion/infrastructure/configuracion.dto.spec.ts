import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { GuardarCarteleraDto } from './configuracion.dto';

const perfil = (segundosPorPantalla: number) => ({
  id: 'tv2',
  nombre: 'TV 2',
  plantilla: 'menu',
  titulo: 'MENÚ',
  mostrarPrecios: true,
  incluirPedidosListos: false,
  segundosPorPantalla,
});

describe('GuardarCarteleraDto · perfiles TV', () => {
  it('acepta perfiles con segundos >= 3 y raíz opcional', async () => {
    const dto = plainToInstance(GuardarCarteleraDto, {
      tvActiva: true,
      perfiles: [perfil(3)],
      secciones: [],
    });
    await expect(validate(dto)).resolves.toEqual([]);
  });

  it('segundosPorPantalla < 3 en un perfil se rechaza', async () => {
    const dto = plainToInstance(GuardarCarteleraDto, {
      tvActiva: true,
      perfiles: [perfil(2)],
      secciones: [],
    });
    const errores = await validate(dto);
    expect(errores.length).toBeGreaterThan(0);
    expect(JSON.stringify(errores)).toContain('segundosPorPantalla');
  });

  it('segundosPorPantalla < 3 en la raíz se rechaza; solo raíz sigue válido', async () => {
    const malo = plainToInstance(GuardarCarteleraDto, {
      tvActiva: true,
      plantilla: 'grid',
      titulo: '',
      mostrarPrecios: true,
      incluirPedidosListos: true,
      segundosPorPantalla: 2,
      secciones: [],
    });
    expect((await validate(malo)).length).toBeGreaterThan(0);

    const bueno = plainToInstance(GuardarCarteleraDto, {
      tvActiva: true,
      plantilla: 'grid',
      titulo: '',
      mostrarPrecios: true,
      incluirPedidosListos: true,
      segundosPorPantalla: 9,
      secciones: [],
    });
    await expect(validate(bueno)).resolves.toEqual([]);
  });

  it('seccionIds por perfil e id de sección estables (UUID) se aceptan; no-UUID se rechaza', async () => {
    const sec = '11111111-1111-4111-8111-111111111111';
    const bueno = plainToInstance(GuardarCarteleraDto, {
      tvActiva: true,
      perfiles: [{ ...perfil(9), seccionIds: [sec] }],
      secciones: [{ id: sec, titulo: 'Bebidas', platoIds: [] }],
    });
    await expect(validate(bueno)).resolves.toEqual([]);
    const malo = plainToInstance(GuardarCarteleraDto, {
      tvActiva: true,
      perfiles: [{ ...perfil(9), seccionIds: ['bebidas'] }],
      secciones: [],
    });
    expect((await validate(malo)).length).toBeGreaterThan(0);
  });

  it('id de perfil fuera de tv1|tv2 se rechaza', async () => {
    const dto = plainToInstance(GuardarCarteleraDto, {
      tvActiva: true,
      perfiles: [{ ...perfil(9), id: 'tv3' }],
      secciones: [],
    });
    expect((await validate(dto)).length).toBeGreaterThan(0);
  });

  it('seccionIds null (todas) y [] (ninguna) se aceptan y se distinguen', async () => {
    for (const seccionIds of [null, []]) {
      const dto = plainToInstance(GuardarCarteleraDto, {
        tvActiva: true,
        perfiles: [{ ...perfil(9), seccionIds }],
        secciones: [],
      });
      await expect(validate(dto)).resolves.toEqual([]);
      expect(dto.perfiles?.[0].seccionIds).toEqual(seccionIds);
    }
  });
});
