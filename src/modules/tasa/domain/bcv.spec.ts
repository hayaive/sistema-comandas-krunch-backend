import {
  motivoRechazo,
  parsearNumeroVe,
  parsearTasaBcv,
  proximoCorte,
  redondearTasa,
  ultimoCorte,
} from './bcv';

// Fragmento con la forma real de bcv.org.ve (otras monedas antes y después).
const HTML = `
<div id="euro" class="col-sm-12 col-xs-12 "><div class="field-content">
  <div class="row recuadrotsmc"><div class="col-sm-6 col-xs-6"><span> EUR </span></div>
  <div class="col-sm-6 col-xs-6 centrado"><strong> 1.050,12340000 </strong></div></div></div></div>
<div id="dolar" class="col-sm-12 col-xs-12 "><div class="field-content">
  <div class="row recuadrotsmc"><div class="col-sm-6 col-xs-6">
  <img src="/sites/all/themes/bcv/images/usa.png"/> <span> USD</span></div>
  <div class="col-sm-6 col-xs-6 centrado"><strong> 937,35390000 </strong></div></div></div></div>`;

describe('parseo BCV', () => {
  it('lee el <strong> del bloque #dolar, no el de otra moneda', () => {
    expect(parsearTasaBcv(HTML)).toBe(937.3539);
  });

  it('sin el bloque #dolar → NaN', () => {
    expect(
      parsearTasaBcv('<html><div id="euro"><strong>1,0</strong></div>'),
    ).toBeNaN();
  });

  it('coma decimal y punto de miles', () => {
    expect(parsearNumeroVe(' 937,35390000 ')).toBe(937.3539);
    expect(parsearNumeroVe('1.234,5')).toBe(1234.5);
    expect(parsearNumeroVe('36')).toBe(36);
    expect(parsearNumeroVe('abc')).toBeNaN();
    expect(parsearNumeroVe('')).toBeNaN();
  });

  it('redondea a 4 decimales, como numeric(14,4)', () => {
    expect(redondearTasa(937.35385)).toBe(937.3539);
    expect(redondearTasa(36.12344)).toBe(36.1234);
  });
});

describe('cortes de 00:00 y 12:00 de Caracas (UTC-4), sin importar la zona del servidor', () => {
  // Caracas 11:59 = 15:59 UTC
  it('11:59 → 12:00 del mismo día', () => {
    expect(proximoCorte(new Date('2026-12-09T15:59:00Z')).toISOString()).toBe(
      '2026-12-09T16:00:00.000Z',
    );
  });

  it('12:00:01 → 00:00 del día siguiente', () => {
    expect(proximoCorte(new Date('2026-12-09T16:00:01Z')).toISOString()).toBe(
      '2026-12-10T04:00:00.000Z',
    );
  });

  it('justo en el corte, el próximo es el siguiente', () => {
    expect(proximoCorte(new Date('2026-12-09T16:00:00Z')).toISOString()).toBe(
      '2026-12-10T04:00:00.000Z',
    );
  });

  it('23:30 de Caracas (ya es otro día en UTC) → 00:00 de Caracas', () => {
    expect(proximoCorte(new Date('2026-12-10T03:30:00Z')).toISOString()).toBe(
      '2026-12-10T04:00:00.000Z',
    );
  });

  it('último corte: 08:00 de Caracas → 00:00 del mismo día', () => {
    expect(ultimoCorte(new Date('2026-12-09T12:00:00Z')).toISOString()).toBe(
      '2026-12-09T04:00:00.000Z',
    );
  });
});

describe('sanidad', () => {
  it('rechaza no finitos, ≤ 0 y saltos de más de ±50 %', () => {
    expect(motivoRechazo(NaN, 100)).not.toBeNull();
    expect(motivoRechazo(Infinity, 100)).not.toBeNull();
    expect(motivoRechazo(0, 100)).not.toBeNull();
    expect(motivoRechazo(-1, null)).not.toBeNull();
    expect(motivoRechazo(151, 100)).not.toBeNull();
    expect(motivoRechazo(49, 100)).not.toBeNull();
  });

  it('acepta dentro del rango y cualquier valor positivo si no hay vigente', () => {
    expect(motivoRechazo(150, 100)).toBeNull();
    expect(motivoRechazo(50, 100)).toBeNull();
    expect(motivoRechazo(937.35, null)).toBeNull();
  });
});
