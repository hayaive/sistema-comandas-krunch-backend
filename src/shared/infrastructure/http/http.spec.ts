import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { QueryFailedError } from 'typeorm';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../domain/errors';
import { Paginated } from '../../domain/pagination';
import { envelope } from './api-response';
import { HealthController } from './health.controller';
import { toHttpError } from './http-error';
import { aplicarSeguridadHttp, SeguridadInterceptor } from './seguridad';

describe('formato de respuesta', () => {
  it('envuelve un objeto con metadata null', () => {
    expect(envelope(200, '/auth/me', { id: 1 })).toEqual({
      status: 200,
      path: '/auth/me',
      data: { id: 1 },
      metadata: null,
    });
  });

  it('convierte undefined en data null', () => {
    expect(envelope(200, '/auth/logout', undefined).data).toBeNull();
  });

  it('un Paginated se convierte en data + metadata', () => {
    const page = Paginated.of(['a', 'b'], 9, { page: 2, limit: 2 });
    expect(envelope(200, '/platos', page)).toEqual({
      status: 200,
      path: '/platos',
      data: ['a', 'b'],
      metadata: { page: 2, limit: 2, total: 9, totalPages: 5, truncado: true },
    });
  });
});

describe('toHttpError', () => {
  it('errores de dominio → 404 / 409 con details', () => {
    expect(toHttpError(new NotFoundError('No existe'))).toEqual({
      status: 404,
      message: 'No existe',
    });
    expect(
      toHttpError(new ConflictError('Pendientes', { pendientes: 2 })),
    ).toEqual({
      status: 409,
      message: 'Pendientes',
      details: { pendientes: 2 },
    });
  });

  it('validación → 400 con details', () => {
    const e = new BadRequestException({
      message: 'Datos de entrada inválidos',
      details: [{ campo: 'x', errores: ['y'] }],
    });
    expect(toHttpError(e)).toEqual({
      status: 400,
      message: 'Datos de entrada inválidos',
      details: [{ campo: 'x', errores: ['y'] }],
    });
  });

  it('traduce los mensajes por defecto de Nest y conserva los propios', () => {
    expect(toHttpError(new UnauthorizedException())).toEqual({
      status: 401,
      message: 'No autenticado',
    });
    expect(toHttpError(new ForbiddenException())).toEqual({
      status: 403,
      message: 'No tienes permiso para esta acción',
    });
    expect(toHttpError(new NotFoundException('Cannot GET /nada'))).toEqual({
      status: 404,
      message: 'Recurso no encontrado',
    });
    expect(
      toHttpError(new UnauthorizedException('Token expirado')).message,
    ).toBe('Token expirado');
  });

  it('429 del throttler', () => {
    expect(toHttpError(new ThrottlerException())).toEqual({
      status: 429,
      message: 'Demasiadas solicitudes, intenta de nuevo en un momento',
    });
  });

  it('errores de Postgres → 409 / 400', () => {
    const pg = (driverError: object) =>
      new QueryFailedError('q', [], Object.assign(new Error('x'), driverError));
    expect(
      toHttpError(pg({ code: '23505', constraint: 'pagos_pedido_id_key' })),
    ).toMatchObject({
      status: 409,
      message: 'El pedido ya fue cobrado',
    });
    expect(
      toHttpError(
        pg({ code: '23514', message: 'la jornada del pedido ya está cerrada' }),
      ),
    ).toEqual({
      status: 409,
      message: 'la jornada del pedido ya está cerrada',
    });
    expect(toHttpError(pg({ code: '22P02' })).status).toBe(400);
    /* Interbloqueo/serialización: 409 reintentable, nunca 500. */
    expect(toHttpError(pg({ code: '40P01' })).status).toBe(409);
    expect(toHttpError(pg({ code: '40001' })).status).toBe(409);
  });

  it('cualquier otra cosa → 500 sin filtrar detalles', () => {
    expect(toHttpError(new Error('secreto interno'))).toEqual({
      status: 500,
      message: 'Error interno del servidor',
    });
  });
});

describe('metadata.truncado', () => {
  it('false cuando la respuesta trae todo', () => {
    const page = Paginated.of(['a', 'b'], 2, { page: 1, limit: 100 });
    expect(envelope(200, '/x', page).metadata).toMatchObject({
      total: 2,
      truncado: false,
    });
  });

  it('true en el histórico cortado a su tope (1000 de 1500)', () => {
    const page = Paginated.of(new Array(1000).fill(0), 1500, {
      page: 1,
      limit: 1000,
    });
    expect(envelope(200, '/ventas/historial', page).metadata).toMatchObject({
      total: 1500,
      truncado: true,
    });
  });
});

describe('seguridad HTTP y health', () => {
  it('ForbiddenError de dominio → 403', () => {
    expect(toHttpError(new ForbiddenError('No'))).toEqual({
      status: 403,
      message: 'No',
    });
  });

  it('aplicarSeguridadHttp desactiva x-powered-by', () => {
    const app = { disable: jest.fn() };
    aplicarSeguridadHttp(app);
    expect(app.disable).toHaveBeenCalledWith('x-powered-by');
  });

  it('el interceptor pone headers y quita X-Powered-By; HSTS/CSP solo en producción', () => {
    const headers = new Map<string, string>();
    const res = {
      setHeader: (k: string, v: string) => headers.set(k, v),
      removeHeader: jest.fn(),
    };
    const ctx = {
      switchToHttp: () => ({ getResponse: () => res }),
    } as never;
    const next = { handle: jest.fn().mockReturnValue('ok') };

    new SeguridadInterceptor(false).intercept(ctx, next as never);
    expect(res.removeHeader).toHaveBeenCalledWith('X-Powered-By');
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headers.has('Strict-Transport-Security')).toBe(false);

    new SeguridadInterceptor(true).intercept(ctx, next as never);
    expect(headers.get('Strict-Transport-Security')).toContain('max-age=');
    expect(headers.get('Content-Security-Policy')).toContain(
      "default-src 'none'",
    );
  });

  it('health: ok con base viva, 503 si la base no responde', async () => {
    const vivo = new HealthController({
      query: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as never);
    await expect(vivo.health()).resolves.toMatchObject({
      estado: 'ok',
      baseDeDatos: 'ok',
    });
    const caido = new HealthController({
      query: jest.fn().mockRejectedValue(new Error('sin conexión')),
    } as never);
    await expect(caido.health()).rejects.toMatchObject({ status: 503 });
  });
});
