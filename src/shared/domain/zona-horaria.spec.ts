import { rangoNegocio } from './zona-horaria';

describe('rangoNegocio (America/Caracas)', () => {
  it('fecha sola: día completo en Caracas (UTC-4), hasta incluido', () => {
    expect(rangoNegocio('2026-12-24', '2026-12-24')).toEqual({
      desde: '2026-12-24T04:00:00.000Z',
      hasta: '2026-12-25T04:00:00.000Z',
    });
  });

  it('fecha-hora sin zona se lee en Caracas', () => {
    expect(rangoNegocio('2026-12-24T20:00:00', '2026-12-24T23:00:00')).toEqual({
      desde: '2026-12-25T00:00:00.000Z',
      hasta: '2026-12-25T03:00:00.000Z',
    });
  });

  it('con Z o desfase se respeta el instante', () => {
    expect(
      rangoNegocio('2026-12-24T04:00:00.000Z', '2026-12-25T00:00:00-04:00'),
    ).toEqual({
      desde: '2026-12-24T04:00:00.000Z',
      hasta: '2026-12-25T04:00:00.000Z',
    });
  });

  it('desde posterior a hasta se rechaza', () => {
    expect(() => rangoNegocio('2026-12-25', '2026-12-24')).toThrow();
  });
});
