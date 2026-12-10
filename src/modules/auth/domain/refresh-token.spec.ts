import {
  formatearRefreshToken,
  generarSecreto,
  hashSecreto,
  parsearRefreshToken,
} from './refresh-token';

describe('refresh token', () => {
  const sesionId = '6f1c1d2e-3b4a-4c5d-8e9f-0a1b2c3d4e5f';

  it('ida y vuelta: formatear → parsear', () => {
    const secreto = generarSecreto();
    expect(
      parsearRefreshToken(formatearRefreshToken({ sesionId, secreto })),
    ).toEqual({
      sesionId,
      secreto,
    });
  });

  it('rechaza tokens mal formados', () => {
    expect(parsearRefreshToken('basura')).toBeNull();
    expect(parsearRefreshToken(`${sesionId}.corto`)).toBeNull();
    expect(parsearRefreshToken(`no-uuid.${generarSecreto()}`)).toBeNull();
    expect(
      parsearRefreshToken(`${sesionId}.${generarSecreto()}.extra`),
    ).toBeNull();
  });

  it('hash sha256 en hex, determinista', () => {
    expect(hashSecreto('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
