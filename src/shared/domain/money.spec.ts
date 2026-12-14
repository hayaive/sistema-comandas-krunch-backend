import { aCentavos, bsAUsd, usdABs } from './money';

describe('money', () => {
  it('convierte a centavos sin errores de coma flotante', () => {
    expect(aCentavos(0.1 + 0.2)).toBe(30);
    expect(aCentavos(6.5)).toBe(650);
  });

  it('usdABs calcula round(usd * tasa, 2) exacto y half-up', () => {
    expect(usdABs(6.5, 124.5)).toBe(809.25);
    expect(usdABs(1, 0.005)).toBe(0.01); // 0.005 -> 0.01 (half-up)
    expect(usdABs(1, 0.0049)).toBe(0);
    expect(usdABs(99_999_999.99, 1234.5678)).toBe(123456779987.65);
  });
  it('bsAUsd convierte Bs a $ con la tasa (ejemplo de Elis)', () => {
    expect(bsAUsd(1000, 939)).toBe(1.06);
    expect(bsAUsd(1000, 1000)).toBe(1);
    expect(bsAUsd(939, 939)).toBe(1);
  });
});
