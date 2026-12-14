/* Aritmética de dinero sin errores de coma flotante: se trabaja en centavos
   (enteros) y, para multiplicar por la tasa, con BigInt. */

export const aCentavos = (monto: number): number => Math.round(monto * 100);
export const deCentavos = (centavos: number): number => centavos / 100;

/** round(usd * tasa, 2) con redondeo half-up, igual que `round(numeric, 2)` de Postgres. */
/** round(bs / tasa, 2) half-up con BigInt: Bs 1.000 a tasa 939 = $1.06. */
export function bsAUsd(bs: number, tasa: number): number {
  const bsCentavos = BigInt(aCentavos(bs)); // 1e-2 Bs
  const tasa4 = BigInt(Math.round(tasa * 10_000)); // 1e-4
  // centavos de $ = bsCentavos * 1e4 / tasa4, half-up
  const num = bsCentavos * 10_000n;
  const centavos = (num * 2n + tasa4) / (tasa4 * 2n);
  return Number(centavos) / 100;
}

export function usdABs(usd: number, tasa: number): number {
  const centavos = BigInt(aCentavos(usd)); // 1e-2
  const tasa4 = BigInt(Math.round(tasa * 10_000)); // 1e-4
  const producto = centavos * tasa4; // 1e-6 Bs
  const bsCentavos = (producto + 5_000n) / 10_000n; // a 1e-2, half-up (montos >= 0)
  return Number(bsCentavos) / 100;
}
