import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { QueryFailedError } from 'typeorm';
import { ConflictError, NotFoundError } from '../../domain/errors';
import { Paginated } from '../../domain/pagination';
import { envelope } from './api-response';
import { toHttpError } from './http-error';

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
      metadata: { page: 2, limit: 2, total: 9, totalPages: 5 },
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
  });

  it('cualquier otra cosa → 500 sin filtrar detalles', () => {
    expect(toHttpError(new Error('secreto interno'))).toEqual({
      status: 500,
      message: 'Error interno del servidor',
    });
  });
});
