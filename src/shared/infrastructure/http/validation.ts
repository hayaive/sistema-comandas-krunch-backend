import {
  BadRequestException,
  type ValidationError,
  ValidationPipe,
} from '@nestjs/common';

interface FieldError {
  campo: string;
  errores: string[];
}

function flatten(errors: ValidationError[], parent = ''): FieldError[] {
  return errors.flatMap((e) => {
    const campo = parent ? `${parent}.${e.property}` : e.property;
    const own: FieldError[] = e.constraints
      ? [{ campo, errores: Object.values(e.constraints) }]
      : [];
    return [...own, ...flatten(e.children ?? [], campo)];
  });
}

export const validationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  exceptionFactory: (errors) =>
    new BadRequestException({
      message: 'Datos de entrada inválidos',
      details: flatten(errors),
    }),
});
