import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import type {
  ApiResponse,
  PageMetadata,
} from '../src/shared/infrastructure/http/api-response';
import { E2E_ADMIN } from './e2e-env';

/* Recorre la API real contra Postgres (base krunch_test). Los tests van en orden
   y comparten estado; el de rate limit va al final porque agota el login. */

interface Tokens {
  accessToken: string;
  refreshToken: string;
}
interface Perfil {
  id: string;
  permisos: string[];
}
interface ErrorData {
  message: string;
  details?: unknown;
}
interface Pedido {
  id: string;
  numeroDia: number;
  estado: string;
  totalUsd: number;
  pago: { tasaBcv: number; montoBs: number | null } | null;
}

const body = <T>(res: request.Response): ApiResponse<T> =>
  res.body as ApiResponse<T>;
const data = <T>(res: request.Response): T => body<T>(res).data;
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('Krunch API (e2e)', () => {
  let app: INestApplication<App>;
  const api = () => request(app.getHttpServer());

  let admin: Tokens & { usuario: Perfil };
  let mesero: Tokens & { usuario: Perfil };
  let meseroId: string;
  const platos: Record<string, string> = {};
  const metodos: Record<string, string> = {};

  const login = (username: string, password: string) =>
    api()
      .post('/auth/login')
      .set('User-Agent', 'jest-e2e')
      .send({ username, password });

  const crearPedido = (items: { platoId: string; cantidad: number }[]) =>
    api()
      .post('/pedidos')
      .set(bearer(mesero.accessToken))
      .send({ items, referencia: 'Cliente e2e' });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('login con password incorrecto → 401 con el formato uniforme', async () => {
    const res = await login(E2E_ADMIN.username, 'incorrecta').expect(401);
    expect(res.body).toEqual({
      status: 401,
      path: '/auth/login',
      data: { message: 'Usuario o contraseña incorrectos' },
      metadata: null,
    });
  });

  it('login admin → tokens; GET /auth/me (endpoint protegido) → 200 con los 9 permisos', async () => {
    const res = await login(
      ` ${E2E_ADMIN.username.toUpperCase()} `,
      E2E_ADMIN.password,
    ).expect(200);
    admin = data(res);
    expect(admin.accessToken).toEqual(expect.any(String));
    expect(admin.refreshToken).toMatch(/^[0-9a-f-]{36}\.[\w-]{43}$/);

    const me = await api()
      .get('/auth/me')
      .set(bearer(admin.accessToken))
      .expect(200);
    expect(body(me)).toMatchObject({
      status: 200,
      path: '/auth/me',
      metadata: null,
    });
    expect(data<Perfil>(me).permisos).toHaveLength(9);
  });

  it('sin token o con token inválido → 401', async () => {
    const sinToken = await api().get('/auth/me').expect(401);
    expect(body<ErrorData>(sinToken).data.message).toBe(
      'Falta el token de acceso',
    );
    await api().get('/auth/me').set(bearer('no.es.un.jwt')).expect(401);
  });

  it('listado paginado → data + metadata', async () => {
    const res = await api()
      .get('/platos?page=2&limit=4')
      .set(bearer(admin.accessToken))
      .expect(200);
    expect(body(res).metadata).toEqual<PageMetadata>({
      page: 2,
      limit: 4,
      total: 9,
      totalPages: 3,
      truncado: true,
    });
    expect(data<unknown[]>(res)).toHaveLength(4);

    const todos = await api()
      .get('/platos?limit=100')
      .set(bearer(admin.accessToken))
      .expect(200);
    for (const p of data<{ id: string; nombre: string }[]>(todos))
      platos[p.nombre] = p.id;
    const ms = await api()
      .get('/metodos-pago')
      .set(bearer(admin.accessToken))
      .expect(200);
    for (const m of data<{ id: string; clave: string }[]>(ms))
      metodos[m.clave] = m.id;

    await api()
      .get('/platos?limit=500')
      .set(bearer(admin.accessToken))
      .expect(400);
  });

  it('validación: campos de más o inválidos → 400 con details', async () => {
    const res = await api()
      .post('/categorias')
      .set(bearer(admin.accessToken))
      .send({ nombre: '', extra: 1 })
      .expect(400);
    const err = body<ErrorData>(res).data;
    expect(err.message).toBe('Datos de entrada inválidos');
    expect(err.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ campo: 'extra' }),
        expect.objectContaining({ campo: 'nombre' }),
      ]),
    );
  });

  it('admin crea un Mesero; el Mesero toma pedidos pero recibe 403 en /usuarios', async () => {
    const roles = await api()
      .get('/roles')
      .set(bearer(admin.accessToken))
      .expect(200);
    const rolMesero = data<{ id: string; nombre: string }[]>(roles).find(
      (r) => r.nombre === 'Mesero',
    )!;
    const creado = await api()
      .post('/usuarios')
      .set(bearer(admin.accessToken))
      .send({
        username: 'Mesero.Uno',
        nombre: 'Mesero Uno',
        password: 'mesero-123',
        rolId: rolMesero.id,
      })
      .expect(201);
    meseroId = data<{ id: string; username: string }>(creado).id;
    expect(data<{ username: string }>(creado).username).toBe('mesero.uno');

    mesero = data(await login('mesero.uno', 'mesero-123').expect(200));

    const prohibido = await api()
      .get('/usuarios')
      .set(bearer(mesero.accessToken))
      .expect(403);
    expect(body(prohibido)).toEqual({
      status: 403,
      path: '/usuarios',
      data: {
        message: 'No tienes permiso para esta acción',
        details: { requiereAlgunoDe: ['usuarios'] },
      },
      metadata: null,
    });
  });

  let pagado: Pedido;

  it('flujo cocina → cobrar → pagado; la tasa del cobro queda congelada', async () => {
    const creado = await crearPedido([
      { platoId: platos['Pepito Krunch especial'], cantidad: 2 },
      { platoId: platos['Malta 355 ml'], cantidad: 1 },
    ]).expect(201);
    const pedido = data<Pedido>(creado);
    expect(pedido).toMatchObject({
      numeroDia: 1,
      estado: 'cocina',
      totalUsd: 14.5,
    });

    // Solo se cobra desde «cobrar».
    const enCocina = await api()
      .post(`/pedidos/${pedido.id}/cobro`)
      .set(bearer(admin.accessToken))
      .send({ metodoId: metodos.pago_movil })
      .expect(409);
    expect(body<ErrorData>(enCocina).data.details).toEqual({
      estado: 'cocina',
    });

    await api()
      .post(`/cocina/pedidos/${pedido.id}/listo`)
      .set(bearer(admin.accessToken))
      .expect(200);
    const cobro = await api()
      .post(`/pedidos/${pedido.id}/cobro`)
      .set(bearer(admin.accessToken))
      .send({ metodoId: metodos.pago_movil })
      .expect(201);
    // El cobro devuelve la lista de partes (mixto = varias).
    expect(data<unknown[]>(cobro)).toHaveLength(1);
    expect(data<Record<string, unknown>[]>(cobro)[0]).toMatchObject({
      montoUsd: 14.5,
      montoBs: 1805.25,
      tasaBcv: 124.5,
    });

    // Doble cobro → 409.
    await api()
      .post(`/pedidos/${pedido.id}/cobro`)
      .set(bearer(admin.accessToken))
      .send({ metodoId: metodos.pago_movil })
      .expect(409);

    // Cambiar la tasa no toca el cobro ya hecho.
    await api()
      .post('/tasa')
      .set(bearer(admin.accessToken))
      .send({ tasa: 130 })
      .expect(201);
    await api()
      .post('/tasa')
      .set(bearer(admin.accessToken))
      .send({ tasa: 130 })
      .expect(200);
    pagado = data<Pedido>(
      await api()
        .get(`/pedidos/${pedido.id}`)
        .set(bearer(admin.accessToken))
        .expect(200),
    );
    expect(pagado.pago).toMatchObject({ tasaBcv: 124.5, montoBs: 1805.25 });
  });

  it('editar un pedido vivo: conserva el precio copiado, recalcula y registra quién; Caja anula', async () => {
    type PedidoEditable = Pedido & {
      tipo: string;
      referencia: string;
      editadoEn: string | null;
      editadoPor: { id: string; nombre: string } | null;
      items: { id: string; platoId: string; cantidad: number; nota: string }[];
    };
    const creado = data<PedidoEditable>(
      await crearPedido([
        { platoId: platos['Malta 355 ml'], cantidad: 1 },
        { platoId: platos['Papas rústicas'], cantidad: 1 },
      ]).expect(201),
    );
    expect(creado.editadoEn).toBeNull();
    const malta = creado.items.find(
      (i) => i.platoId === platos['Malta 355 ml'],
    )!;

    const editado = data<PedidoEditable>(
      await api()
        .patch(`/pedidos/${creado.id}`)
        .set(bearer(mesero.accessToken))
        .send({
          items: [
            {
              itemId: malta.id,
              platoId: malta.platoId,
              cantidad: 3,
              nota: 'fría',
            },
            { platoId: platos['Tequeños (6 und)'], cantidad: 1 },
          ],
          referencia: 'Mesa 2',
          notaGeneral: '',
        })
        .expect(200),
    );
    expect(editado).toMatchObject({
      id: creado.id,
      numeroDia: creado.numeroDia,
      estado: 'cocina',
      tipo: 'para llevar',
      referencia: 'Mesa 2',
      totalUsd: 7.5, // 3 × 1.50 + 3.00; las papas se quitaron
      editadoPor: { id: mesero.usuario.id, nombre: 'Mesero Uno' },
    });
    expect(editado.editadoEn).not.toBeNull();
    expect(editado.items).toHaveLength(2);
    expect(editado.items.find((i) => i.id === malta.id)).toMatchObject({
      cantidad: 3,
      nota: 'fría',
    });

    // Validación del DTO: sin líneas → 400.
    await api()
      .patch(`/pedidos/${creado.id}`)
      .set(bearer(mesero.accessToken))
      .send({ items: [], referencia: 'Mesa 2' })
      .expect(400);

    // El Mesero no anula; Caja (cocina/cobrar) sí.
    await api()
      .post(`/pedidos/${creado.id}/anular`)
      .set(bearer(mesero.accessToken))
      .send({ motivo: 'error' })
      .expect(403);
    await api()
      .post(`/pedidos/${creado.id}/anular`)
      .set(bearer(admin.accessToken))
      .send({ motivo: 'Se equivocó de mesa' })
      .expect(200);

    // Anulado ya no se edita.
    const res = await api()
      .patch(`/pedidos/${creado.id}`)
      .set(bearer(mesero.accessToken))
      .send({
        items: [{ itemId: malta.id, platoId: malta.platoId, cantidad: 1 }],
        referencia: 'Mesa 2',
      })
      .expect(409);
    expect(body<ErrorData>(res).data.details).toEqual({ estado: 'anulado' });
  });

  it('cierre: 409 con pendientes; luego cierra, abre la siguiente y el día cerrado no se modifica', async () => {
    const pendiente = data<Pedido>(
      await crearPedido([
        { platoId: platos['Malta 355 ml'], cantidad: 1 },
      ]).expect(201),
    );

    const rechazado = await api()
      .post('/jornadas/actual/cierre')
      .set(bearer(admin.accessToken))
      .expect(409);
    expect(body<ErrorData>(rechazado).data.details).toEqual({ pendientes: 1 });

    await api()
      .post(`/pedidos/${pendiente.id}/anular`)
      .set(bearer(admin.accessToken))
      .send({ motivo: 'Cliente se fue' })
      .expect(200);

    const cierre = await api()
      .post('/jornadas/actual/cierre')
      .set(bearer(admin.accessToken))
      .expect(201);
    expect(data(cierre)).toMatchObject({
      numero: 1,
      totalUsd: 14.5,
      numPedidos: 1,
      ticketPromedio: 14.5,
      desglose: [
        {
          metodo: 'Pago móvil',
          moneda: 'bs',
          cantidad: 1,
          montoUsd: 14.5,
          montoBs: 1805.25,
        },
      ],
    });

    const actual = await api()
      .get('/jornadas/actual')
      .set(bearer(admin.accessToken))
      .expect(200);
    expect(data(actual)).toMatchObject({ numero: 2, ultimoNumero: 0 });

    // Reintento del cierre (doble toque): devuelve el cierre existente y
    // NO cierra la jornada nueva vacía.
    const reintento = await api()
      .post('/jornadas/actual/cierre')
      .set(bearer(admin.accessToken))
      .expect(201);
    expect(data(reintento)).toMatchObject({ numero: 1, totalUsd: 14.5 });
    const sigue = await api()
      .get('/jornadas/actual')
      .set(bearer(admin.accessToken))
      .expect(200);
    expect(data(sigue)).toMatchObject({ numero: 2, ultimoNumero: 0 });

    // Trigger de la base: la jornada cerrada es inmutable.
    const res = await api()
      .post(`/pedidos/${pagado.id}/anular`)
      .set(bearer(admin.accessToken))
      .send({ motivo: 'tarde' })
      .expect(409);
    expect(body<ErrorData>(res).data.message).toBe(
      'la jornada del pedido ya está cerrada',
    );
  });

  it('correlativo atómico: 15 pedidos simultáneos reciben 1..15 sin repetir', async () => {
    const respuestas = await Promise.all(
      Array.from({ length: 15 }, () =>
        crearPedido([{ platoId: platos['Malta 355 ml'], cantidad: 1 }]),
      ),
    );
    const numeros = respuestas.map((r) => {
      expect(r.status).toBe(201);
      return data<Pedido>(r).numeroDia;
    });
    expect(numeros.sort((a, b) => a - b)).toEqual(
      Array.from({ length: 15 }, (_, i) => i + 1),
    );
  });

  it('refresh rota el token; reusar el anterior revoca la sesión', async () => {
    const sesion = data<Tokens>(
      await login('mesero.uno', 'mesero-123').expect(200),
    );
    const rotado = data<Tokens>(
      await api()
        .post('/auth/refresh')
        .send({ refreshToken: sesion.refreshToken })
        .expect(200),
    );
    expect(rotado.refreshToken).not.toBe(sesion.refreshToken);

    await api()
      .post('/auth/refresh')
      .send({ refreshToken: sesion.refreshToken })
      .expect(401); // reuso
    await api()
      .post('/auth/refresh')
      .send({ refreshToken: rotado.refreshToken })
      .expect(401); // sesión revocada
    await api().get('/auth/me').set(bearer(rotado.accessToken)).expect(401);
  });

  it('sesiones del usuario: última y por día', async () => {
    const ultima = await api()
      .get(`/usuarios/${meseroId}/sesiones/ultima`)
      .set(bearer(admin.accessToken))
      .expect(200);
    expect(data(ultima)).toMatchObject({
      userAgent: 'jest-e2e',
      activa: false,
    });

    const porDia = await api()
      .get(`/usuarios/${meseroId}/sesiones/por-dia`)
      .set(bearer(admin.accessToken))
      .expect(200);
    expect(data(porDia)).toMatchObject({ total: 2 });
  });

  it('desactivar al Mesero corta su sesión en el siguiente request y le impide entrar', async () => {
    await api().get('/auth/me').set(bearer(mesero.accessToken)).expect(200);
    await api()
      .patch(`/usuarios/${meseroId}`)
      .set(bearer(admin.accessToken))
      .send({ activo: false })
      .expect(200);
    await api().get('/auth/me').set(bearer(mesero.accessToken)).expect(401);
    await api()
      .post('/auth/refresh')
      .send({ refreshToken: mesero.refreshToken })
      .expect(401);
    await login('mesero.uno', 'mesero-123').expect(401);
  });

  it('el sistema no se queda sin admin y el rol Admin no se edita', async () => {
    const yo = await api()
      .patch(`/usuarios/${admin.usuario.id}`)
      .set(bearer(admin.accessToken))
      .send({ activo: false })
      .expect(409);
    expect(body<ErrorData>(yo).data.message).toMatch(
      /al menos un usuario activo/,
    );

    const roles = data<{ id: string; nombre: string }[]>(
      await api().get('/roles').set(bearer(admin.accessToken)).expect(200),
    );
    const rolAdmin = roles.find((r) => r.nombre === 'Admin')!;
    await api()
      .patch(`/roles/${rolAdmin.id}`)
      .set(bearer(admin.accessToken))
      .send({ permisos: ['pedidos'] })
      .expect(409);
    await api()
      .delete(`/roles/${rolAdmin.id}`)
      .set(bearer(admin.accessToken))
      .expect(409);
  });

  it('vista TV pública sin token', async () => {
    const res = await api().get('/tv').expect(200);
    expect(data(res)).toMatchObject({ activa: true, tasaBcv: 130 });
  });

  it('crear con clave de idempotencia: el reintento devuelve el mismo pedido', async () => {
    const cuerpo = {
      items: [{ platoId: platos['Malta 355 ml'], cantidad: 1 }],
      referencia: 'Idempotente',
      claveIdempotencia: 'e2e-clave-0001',
    };
    const uno = data<Pedido>(
      await api()
        .post('/pedidos')
        .set(bearer(admin.accessToken))
        .send(cuerpo)
        .expect(201),
    );
    const dos = data<Pedido>(
      await api()
        .post('/pedidos')
        .set(bearer(admin.accessToken))
        .send(cuerpo)
        .expect(201),
    );
    expect(dos.id).toBe(uno.id);
    expect(dos.numeroDia).toBe(uno.numeroDia);
  });

  it('health público, headers de seguridad y reinicio deshabilitado por defecto', async () => {
    const health = await api().get('/health').expect(200);
    expect(data(health)).toMatchObject({ estado: 'ok', baseDeDatos: 'ok' });
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['x-powered-by']).toBeUndefined();

    await api()
      .post('/sistema/reiniciar')
      .set(bearer(admin.accessToken))
      .send({ confirmar: 'REINICIAR' })
      .expect(403);
  });

  it('rate limit: más de 5 logins por minuto → 429 con el formato uniforme', async () => {
    let res: request.Response | undefined;
    for (let i = 0; i < 10; i++) {
      res = await login('nadie', 'x');
      if (res.status === 429) break;
      expect(res.status).toBe(401);
    }
    expect(res!.body).toEqual({
      status: 429,
      path: '/auth/login',
      data: {
        message: 'Demasiadas solicitudes, intenta de nuevo en un momento',
      },
      metadata: null,
    });
  });
});
