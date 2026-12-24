import { HttpException, HttpStatus } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import {
  ConflictError,
  DomainError,
  ForbiddenError,
  InvalidInputError,
  NotFoundError,
  UnauthenticatedError,
} from '../../domain/errors';

export interface HttpError {
  status: number;
  message: string;
  details?: unknown;
}

/** Mensajes legibles para las restricciones UNIQUE/FK que el usuario puede provocar. */
const CONSTRAINT_MESSAGES: Record<string, string> = {
  usuarios_username_key: 'Ese nombre de usuario ya existe',
  roles_nombre_uq: 'Ya existe un rol con ese nombre',
  categorias_nombre_uq: 'Ya existe una categoría con ese nombre',
  metodos_pago_clave_key: 'Ya existe un método de pago con esa clave',
  pagos_pedido_id_key: 'El pedido ya fue cobrado',
  platos_categoria_id_fkey: 'La categoría no existe o todavía tiene platos',
  usuarios_rol_id_fkey: 'El rol no existe o todavía tiene usuarios asignados',
  cartelera_seccion_platos_plato_id_fkey: 'Uno de los platos no existe',
  cartelera_seccion_platos_pkey: 'Un plato está repetido en la misma sección',
};

interface PgDriverError {
  code?: string;
  constraint?: string;
  message?: string;
}

const STATUS_MESSAGES: Partial<Record<number, string>> = {
  [HttpStatus.UNAUTHORIZED]: 'No autenticado',
  [HttpStatus.FORBIDDEN]: 'No tienes permiso para esta acción',
  [HttpStatus.NOT_FOUND]: 'Recurso no encontrado',
  [HttpStatus.TOO_MANY_REQUESTS]:
    'Demasiadas solicitudes, intenta de nuevo en un momento',
};

function fromHttpException(e: HttpException): HttpError {
  const status = e.getStatus();
  // Express adapter: JSON mal formado llega como BadRequest con un SyntaxError de causa.
  if (e.cause instanceof SyntaxError)
    return { status, message: 'El cuerpo de la petición no es JSON válido' };
  const raw = e.getResponse();
  const body = (
    typeof raw === 'object' && raw !== null ? raw : { message: raw }
  ) as {
    message?: unknown;
    details?: unknown;
    error?: unknown;
  };
  const { message, details } = body;
  if (Array.isArray(message)) {
    return { status, message: 'Datos de entrada inválidos', details: message };
  }
  // Nest pone `error` solo cuando se pasó un mensaje propio; sin él (o con el
  // "Cannot GET /x" del router) se usa el texto en español del status.
  const propio =
    typeof message === 'string' &&
    (body.error !== undefined ||
      typeof raw === 'string' ||
      details !== undefined) &&
    !/^Cannot [A-Z]+ /.test(message) &&
    status !== Number(HttpStatus.TOO_MANY_REQUESTS);
  const texto = propio
    ? message
    : (STATUS_MESSAGES[status] ??
      (typeof message === 'string' ? message : e.message));
  return details === undefined
    ? { status, message: texto }
    : { status, message: texto, details };
}

function fromDomainError(e: DomainError): HttpError {
  const status =
    e instanceof NotFoundError
      ? HttpStatus.NOT_FOUND
      : e instanceof ForbiddenError
        ? HttpStatus.FORBIDDEN
        : e instanceof ConflictError
          ? HttpStatus.CONFLICT
          : e instanceof UnauthenticatedError
            ? HttpStatus.UNAUTHORIZED
            : e instanceof InvalidInputError
              ? HttpStatus.BAD_REQUEST
              : HttpStatus.UNPROCESSABLE_ENTITY;
  return {
    status,
    message: e.message,
    ...(e.details !== undefined && { details: e.details }),
  };
}

/* La base es la última red: si la app deja pasar algo, Postgres responde con
   23505/23503/23514 y aquí se convierte en 409 (ver data-model.md). */
function fromQueryFailed(pg: PgDriverError): HttpError | null {
  const known = pg.constraint ? CONSTRAINT_MESSAGES[pg.constraint] : undefined;
  switch (pg.code) {
    case '23505':
      return {
        status: 409,
        message: known ?? 'Ya existe un registro con esos datos',
        details: { constraint: pg.constraint },
      };
    case '23503':
      return {
        status: 409,
        message:
          known ?? 'El registro está en uso o referencia algo que no existe',
        details: { constraint: pg.constraint },
      };
    case '23514':
      // Sin `constraint` es un trigger de integridad: su mensaje ya es legible.
      return pg.constraint
        ? {
            status: 409,
            message: 'Los datos no cumplen las reglas del negocio',
            details: { constraint: pg.constraint },
          }
        : { status: 409, message: pg.message ?? 'Operación no permitida' };
    case '40P01': // deadlock_detected
    case '40001': // serialization_failure: reintentar la operación
      return {
        status: 409,
        message: 'Otra operación simultánea chocó con esta: inténtalo de nuevo',
        details: { constraint: pg.constraint },
      };
    case '22P02':
    case '22003':
      return { status: 400, message: 'Valor con formato inválido' };
    default:
      return null;
  }
}

export function toHttpError(exception: unknown): HttpError {
  if (exception instanceof HttpException) return fromHttpException(exception);
  if (exception instanceof DomainError) return fromDomainError(exception);
  if (exception instanceof QueryFailedError) {
    const mapped = fromQueryFailed(exception.driverError as PgDriverError);
    if (mapped) return mapped;
  }
  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    message: 'Error interno del servidor',
  };
}
