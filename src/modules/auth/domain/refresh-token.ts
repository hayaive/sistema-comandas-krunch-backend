import { createHash, randomBytes } from 'node:crypto';

/* Refresh token = `<sesion_id>.<secreto>` (data-model.md). El secreto son 32
   bytes aleatorios en base64url; en la base solo se guarda sha256(secreto) en hex.
   No hace falta argon2: el secreto ya tiene 256 bits de entropía. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SECRETO = /^[A-Za-z0-9_-]{43}$/; // 32 bytes en base64url sin relleno

export interface RefreshToken {
  sesionId: string;
  secreto: string;
}

export const generarSecreto = (): string =>
  randomBytes(32).toString('base64url');

export const hashSecreto = (secreto: string): string =>
  createHash('sha256').update(secreto).digest('hex');

export const formatearRefreshToken = ({
  sesionId,
  secreto,
}: RefreshToken): string => `${sesionId}.${secreto}`;

export function parsearRefreshToken(token: string): RefreshToken | null {
  const [sesionId, secreto, ...resto] = token.split('.');
  if (
    resto.length > 0 ||
    !UUID.test(sesionId ?? '') ||
    !SECRETO.test(secreto ?? '')
  )
    return null;
  return { sesionId, secreto };
}
