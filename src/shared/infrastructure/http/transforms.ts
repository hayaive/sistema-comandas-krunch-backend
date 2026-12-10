import { Transform } from 'class-transformer';

/** Quita espacios al inicio y al final de los strings. */
export const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

/** Query string "true"/"false" → boolean (otros valores quedan para que falle la validación). */
export const ToBoolean = () =>
  Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  );
