/**
 * Shared Automatic Round-Off calculation helper.
 * Rounds the final payable amount to the nearest whole currency unit when enabled.
 */
export function computeRoundOff(
  exactTotal: number,
  enabled: boolean,
): { roundOff: number; finalTotal: number } {
  const safeExact = Number(Number(exactTotal || 0).toFixed(2));
  if (!enabled) {
    return { roundOff: 0, finalTotal: safeExact };
  }
  const finalTotal = Math.round(safeExact);
  const roundOff = Number((finalTotal - safeExact).toFixed(2));
  return { roundOff, finalTotal };
}
