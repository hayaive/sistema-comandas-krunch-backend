/* Errores de negocio, sin dependencias de framework. El filtro HTTP global
   los traduce a 400/401/404/409. */
export abstract class DomainError extends Error {
  constructor(
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** 400: la petición es válida en forma pero no tiene sentido (p. ej. desde > hasta). */
export class InvalidInputError extends DomainError {}

/** 401: credenciales o sesión inválidas. */
export class UnauthenticatedError extends DomainError {}

/** 403: autenticado, pero la acción exige un permiso más fuerte. */
export class ForbiddenError extends DomainError {}

/** 404 */
export class NotFoundError extends DomainError {}

/** 409: el estado actual no permite la operación. */
export class ConflictError extends DomainError {}
