import {
  ForbiddenError,
  InvalidInputError,
} from '../../../shared/domain/errors';
import type { Cartelera } from '../domain/configuracion';
import { ConfiguracionService } from './configuracion.service';
import type { ConfiguracionRepository } from './configuracion.repository';

const cartelera: Cartelera = {
  tvActiva: true,
  plantilla: 'grid',
  titulo: 'MENÚ',
  mostrarPrecios: false,
  incluirPedidosListos: true,
  segundosPorPantalla: 9,
  perfiles: [
    {
      id: 'tv1',
      nombre: 'TV 1',
      plantilla: 'grid',
      titulo: 'MENÚ',
      mostrarPrecios: false,
      incluirPedidosListos: true,
      segundosPorPantalla: 9,
      seccionIds: null,
    },
    {
      id: 'tv2',
      nombre: 'TV 2',
      plantilla: 'menu',
      titulo: 'MENÚ',
      mostrarPrecios: true,
      incluirPedidosListos: false,
      segundosPorPantalla: 12,
      seccionIds: ['sec-bebidas'],
    },
  ],
  secciones: [
    { id: 'sec-comidas', titulo: 'Comidas', platoIds: [] },
    { id: 'sec-bebidas', titulo: 'Bebidas', platoIds: [] },
  ],
};

function setup(c: Cartelera) {
  const repo = {
    negocio: jest.fn().mockResolvedValue({ nombreNegocio: 'Krunch' }),
    cartelera: jest.fn().mockResolvedValue(c),
    guardarCartelera: jest.fn().mockResolvedValue(undefined),
    seccionesConPlatos: jest.fn().mockResolvedValue([
      { id: 'sec-comidas', titulo: 'Comidas', platos: [] },
      { id: 'sec-bebidas', titulo: 'Bebidas', platos: [] },
    ]),
    tasaVigente: jest.fn().mockResolvedValue(124.5),
    pedidosVivos: jest.fn().mockResolvedValue([
      { numeroDia: 3, estado: 'cocina' },
      { numeroDia: 1, estado: 'cobrar' },
    ]),
    reiniciarDatosPrueba: jest
      .fn()
      .mockResolvedValue({ pagos: 1, pedidos: 2, jornadas: 1, platos: 3 }),
    inventario: jest.fn().mockResolvedValue({}),
    respaldo: jest.fn().mockResolvedValue({}),
    limpiarPruebas: jest.fn().mockResolvedValue({
      pedidos: 2,
      pagos: 1,
      jornadas: 1,
      usuarios: 1,
      sesiones: 3,
      tasas: 4,
      conservados: { platos: 5, categorias: 2, admin: 'admin' },
    }),
  };
  return {
    repo,
    service: new ConfiguracionService(
      repo as unknown as ConfiguracionRepository,
    ),
  };
}

describe('vista TV pública', () => {
  it('TV apagada: solo el nombre del negocio y el perfil', async () => {
    const { service, repo } = setup({ ...cartelera, tvActiva: false });
    const vista = await service.vistaTv();
    expect(vista).toMatchObject({
      activa: false,
      nombreNegocio: 'Krunch',
      perfil: { id: 'tv1', plantilla: 'grid' },
    });
    expect(repo.seccionesConPlatos).not.toHaveBeenCalled();
  });

  it('sin ?perfil responde tv1 (compatibilidad)', async () => {
    const { service } = setup(cartelera);
    const vista = await service.vistaTv();
    expect(vista).toMatchObject({
      activa: true,
      perfil: { id: 'tv1', nombre: 'TV 1' },
      plantilla: 'grid',
      titulo: 'MENÚ',
      segundosPorPantalla: 9,
    });
  });

  it('?perfil=tv2 usa su plantilla/precios/rotación y no trae pedidos', async () => {
    const { service, repo } = setup(cartelera);
    const vista = await service.vistaTv('tv2');
    expect(vista).toMatchObject({
      activa: true,
      perfil: { id: 'tv2', plantilla: 'menu', incluirPedidosListos: false },
      plantilla: 'menu',
      mostrarPrecios: true,
      segundosPorPantalla: 12,
      tasaBcv: 124.5,
      pedidos: null,
    });
    expect(repo.tasaVigente).toHaveBeenCalled();
    expect(repo.pedidosVivos).not.toHaveBeenCalled();
  });

  it('seccionIds null = todas; con selección solo esas (tv2 bebidas)', async () => {
    const { service } = setup(cartelera);
    const tv1 = await service.vistaTv('tv1');
    const tv2 = await service.vistaTv('tv2');
    if (!tv1.activa || !tv2.activa) throw new Error('deben estar activas');
    expect(tv1.secciones.map((x) => x.id)).toEqual([
      'sec-comidas',
      'sec-bebidas',
    ]);
    expect(tv2.secciones.map((x) => x.id)).toEqual(['sec-bebidas']);
  });

  it('seccionIds [] = ninguna explícita; selección huérfana no invierte a todas', async () => {
    const c = {
      ...cartelera,
      perfiles: cartelera.perfiles.map((p) =>
        p.id === 'tv2' ? { ...p, seccionIds: ['sec-borrada'] } : p,
      ),
    };
    const { service } = setup(c);
    const tv2 = await service.vistaTv('tv2');
    if (!tv2.activa) throw new Error('debe estar activa');
    expect(tv2.secciones).toHaveLength(0);
  });

  it('perfil desconocido → 400', async () => {
    const { service } = setup(cartelera);
    await expect(service.vistaTv('tv3')).rejects.toBeInstanceOf(
      InvalidInputError,
    );
  });

  it('separa pedidos en cocina y listos, sin tasa si no se muestran precios', async () => {
    const { service, repo } = setup(cartelera);
    const vista = await service.vistaTv();
    expect(vista).toMatchObject({
      activa: true,
      tasaBcv: null,
      pedidos: { enCocina: [3], listos: [1] },
    });
    expect(repo.tasaVigente).not.toHaveBeenCalled();
  });
});

describe('reinicio de datos: guarda de entorno', () => {
  it('guarda dura: por defecto (sin variable) → 403 y no borra', async () => {
    const { service, repo } = setup(cartelera);
    await expect(service.reiniciarDatosPrueba('u1')).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(repo.reiniciarDatosPrueba).not.toHaveBeenCalled();
  });

  it('con ALLOW_DATA_RESET=false explícito → 403', async () => {
    const { repo } = setup(cartelera);
    const config = { get: jest.fn().mockReturnValue('false') };
    const service = new ConfiguracionService(
      repo as unknown as ConfiguracionRepository,
      config as never,
    );
    await expect(service.reiniciarDatosPrueba('u1')).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(repo.reiniciarDatosPrueba).not.toHaveBeenCalled();
  });

  it('con ALLOW_DATA_RESET=true → ejecuta y devuelve los conteos', async () => {
    const { repo } = setup(cartelera);
    const config = { get: jest.fn().mockReturnValue('true') };
    const service = new ConfiguracionService(
      repo as unknown as ConfiguracionRepository,
      config as never,
    );
    await expect(service.reiniciarDatosPrueba('u1')).resolves.toEqual({
      pagos: 1,
      pedidos: 2,
      jornadas: 1,
      platos: 3,
    });
    expect(repo.reiniciarDatosPrueba).toHaveBeenCalledTimes(1);
  });
});

describe('limpieza de pruebas: guarda de entorno', () => {
  it('guarda dura: por defecto → 403 y no borra', async () => {
    const { service, repo } = setup(cartelera);
    await expect(service.limpiarPruebas('u1')).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(repo.limpiarPruebas).not.toHaveBeenCalled();
  });
  it('con ALLOW_DATA_RESET=false explícito → 403 y no borra', async () => {
    const { repo } = setup(cartelera);
    const service = new ConfiguracionService(
      repo as unknown as ConfiguracionRepository,
      { get: jest.fn().mockReturnValue('false') } as never,
    );
    await expect(service.limpiarPruebas('u1')).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(repo.limpiarPruebas).not.toHaveBeenCalled();
  });
  it('con ALLOW_DATA_RESET=true → ejecuta conservando platos/categorías/admin', async () => {
    const { repo } = setup(cartelera);
    const service = new ConfiguracionService(
      repo as unknown as ConfiguracionRepository,
      { get: jest.fn().mockReturnValue('true') } as never,
    );
    await expect(service.limpiarPruebas('u1')).resolves.toMatchObject({
      conservados: { platos: 5, categorias: 2, admin: 'admin' },
    });
  });
});

describe('guardar cartelera: perfiles y raíz de compatibilidad', () => {
  it('solo raíz (cliente viejo): cambia tv1 y conserva tv2', async () => {
    const { service, repo } = setup(cartelera);
    await service.guardarCartelera({
      tvActiva: true,
      plantilla: 'foto',
      titulo: 'HOY',
      mostrarPrecios: true,
      incluirPedidosListos: false,
      segundosPorPantalla: 5,
      secciones: cartelera.secciones,
    });
    const guardada = (
      repo.guardarCartelera.mock.calls as unknown[][]
    )[0][0] as Cartelera;
    expect(guardada).toMatchObject({
      plantilla: 'foto',
      titulo: 'HOY',
      segundosPorPantalla: 5,
    });
    expect(guardada.perfiles[0]).toMatchObject({
      id: 'tv1',
      plantilla: 'foto',
      titulo: 'HOY',
    });
    expect(guardada.perfiles[1]).toEqual(cartelera.perfiles[1]);
  });

  it('solo perfiles tv2: tv1 y la raíz conservan su valor', async () => {
    const { service, repo } = setup(cartelera);
    await service.guardarCartelera({
      tvActiva: true,
      perfiles: [
        {
          id: 'tv2',
          nombre: 'Menú pared',
          plantilla: 'destacado',
          titulo: 'PROMOS',
          mostrarPrecios: false,
          incluirPedidosListos: true,
          segundosPorPantalla: 7,
        },
      ],
      secciones: cartelera.secciones,
    });
    const guardada = (
      repo.guardarCartelera.mock.calls as unknown[][]
    )[0][0] as Cartelera;
    expect(guardada).toMatchObject({ plantilla: 'grid', titulo: 'MENÚ' });
    expect(guardada.perfiles[0]).toEqual(cartelera.perfiles[0]);
    expect(guardada.perfiles[1]).toMatchObject({
      nombre: 'Menú pared',
      plantilla: 'destacado',
      segundosPorPantalla: 7,
    });
  });

  it('perfiles + raíz en desacuerdo: perfiles manda en tv1 y la raíz lo espeja', async () => {
    const { service, repo } = setup(cartelera);
    await service.guardarCartelera({
      tvActiva: true,
      plantilla: 'foto',
      titulo: 'RAÍZ',
      segundosPorPantalla: 5,
      perfiles: [
        { ...cartelera.perfiles[0], plantilla: 'menu', titulo: 'PERFIL' },
        cartelera.perfiles[1],
      ],
      secciones: cartelera.secciones,
    });
    const guardada = (
      repo.guardarCartelera.mock.calls as unknown[][]
    )[0][0] as Cartelera;
    expect(guardada.perfiles[0]).toMatchObject({
      plantilla: 'menu',
      titulo: 'PERFIL',
    });
    expect(guardada).toMatchObject({ plantilla: 'menu', titulo: 'PERFIL' });
  });

  it('segundosPorPantalla < 3 se rechaza (perfil y raíz)', async () => {
    const { service, repo } = setup(cartelera);
    await expect(
      service.guardarCartelera({
        tvActiva: true,
        perfiles: [{ ...cartelera.perfiles[1], segundosPorPantalla: 2 }],
        secciones: [],
      }),
    ).rejects.toBeInstanceOf(InvalidInputError);
    await expect(
      service.guardarCartelera({
        tvActiva: true,
        segundosPorPantalla: 2,
        secciones: [],
      }),
    ).rejects.toBeInstanceOf(InvalidInputError);
    expect(repo.guardarCartelera).not.toHaveBeenCalled();
  });

  it('guardar poda seccionIds de secciones borradas y conserva las vivas', async () => {
    const { service, repo } = setup(cartelera);
    await service.guardarCartelera({
      tvActiva: true,
      perfiles: [
        { ...cartelera.perfiles[0], seccionIds: ['sec-comidas', 'sec-vieja'] },
        cartelera.perfiles[1],
      ],
      secciones: [
        { id: 'sec-comidas', titulo: 'Comidas', platoIds: [] },
        { id: 'sec-bebidas', titulo: 'Bebidas', platoIds: [] },
      ],
    });
    const guardada = (
      repo.guardarCartelera.mock.calls as unknown[][]
    )[0][0] as Cartelera;
    expect(guardada.perfiles[0].seccionIds).toEqual(['sec-comidas']);
    expect(guardada.perfiles[1].seccionIds).toEqual(['sec-bebidas']);
  });

  it('cliente viejo sin seccionIds ni ids de sección conserva la selección', async () => {
    const { service, repo } = setup(cartelera);
    const tv2Viejo = { ...cartelera.perfiles[1], seccionIds: undefined };
    await service.guardarCartelera({
      tvActiva: true,
      perfiles: [tv2Viejo],
      secciones: [{ titulo: 'Bebidas', platoIds: [] }],
    });
    const guardada = (
      repo.guardarCartelera.mock.calls as unknown[][]
    )[0][0] as Cartelera;
    expect(guardada.perfiles[1].seccionIds).toEqual(['sec-bebidas']);
  });

  it('perfil repetido se rechaza', async () => {
    const { service } = setup(cartelera);
    await expect(
      service.guardarCartelera({
        tvActiva: true,
        perfiles: [cartelera.perfiles[0], cartelera.perfiles[0]],
        secciones: [],
      }),
    ).rejects.toBeInstanceOf(InvalidInputError);
  });

  it('desmarcar la última sección guarda [] (ninguna), no vuelve a todas', async () => {
    const { service, repo } = setup(cartelera);
    await service.guardarCartelera({
      tvActiva: true,
      perfiles: [{ ...cartelera.perfiles[1], seccionIds: [] }],
      secciones: cartelera.secciones,
    });
    const guardada = (
      repo.guardarCartelera.mock.calls as unknown[][]
    )[0][0] as Cartelera;
    expect(guardada.perfiles[1].seccionIds).toEqual([]);
    const vista = await service.vistaTv('tv2');
    if (!vista.activa) throw new Error('debe estar activa');
    /* La vista lee del repo mock (selección bebidas); el guardado es []. */
    expect(guardada.perfiles[0].seccionIds).toBeNull();
  });

  it('guardado sin ids de sección hereda ids por título y conserva selección', async () => {
    const { service, repo } = setup(cartelera);
    await service.guardarCartelera({
      tvActiva: true,
      secciones: [
        { titulo: 'Bebidas', platoIds: [] },
        { titulo: 'Comidas', platoIds: [] },
      ],
    });
    const guardada = (
      repo.guardarCartelera.mock.calls as unknown[][]
    )[0][0] as Cartelera;
    expect(guardada.secciones.map((s) => s.id)).toEqual([
      'sec-bebidas',
      'sec-comidas',
    ]);
    expect(guardada.perfiles[1].seccionIds).toEqual(['sec-bebidas']);
  });
});
