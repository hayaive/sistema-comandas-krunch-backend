/* Aritmética de dinero sin errores de coma flotante: se trabaja en centavos
   (enteros) y, para multiplicar por la tasa, con BigInt. */

export const aCentavos = (monto: number): number => Math.round(monto * 100);
export const deCentavos = (centavos: number): number => centavos / 100;

/** round(usd * tasa, 2) con redondeo half-up, igual que `round(numeric, 2)` de Postgres. */
export function usdABs(usd: number, tasa: number): number {
  const centavos = BigInt(aCentavos(usd)); // 1e-2
  const tasa4 = BigInt(Math.round(tasa * 10_000)); // 1e-4
  const producto = centavos * tasa4; // 1e-6 Bs
  const bsCentavos = (producto + 5_000n) / 10_000n; // a 1e-2, half-up (montos >= 0)
  return Number(bsCentavos) / 100;
}
