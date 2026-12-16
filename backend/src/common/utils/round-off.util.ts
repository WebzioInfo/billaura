/**
 * Authoritative Automatic Round-Off calculation utility.
 * Rounds the final payable amount to the nearest whole currency unit when enabled.
 */
export function computeRoundOff(
  exactTotal: number,
  enabled = true,
): { roundOff: number; finalTotal: number } {
  const safeExact = Number(Number(exactTotal || 0).toFixed(2));
  if (!enabled) {
    return { roundOff: 0, finalTotal: safeExact };
  }
  const finalTotal = Math.round(safeExact);
  const roundOff = Number((finalTotal - safeExact).toFixed(2));
  return { roundOff, finalTotal };
}

interface SalesAdjustments {
  adjustment?: number;
  tdsTcsType?: string;
  tdsTcsAmount?: number;
  autoRoundOff?: boolean;
}

export function salesTotals(subTotal: number, taxTotal: number, values: SalesAdjustments, previous: SalesAdjustments = {}) {
  const adjustment = Number(values.adjustment ?? previous.adjustment ?? 0);
  const tdsTcsType = values.tdsTcsType ?? previous.tdsTcsType ?? 'NONE';
  const tdsTcsAmount = Number(values.tdsTcsAmount ?? previous.tdsTcsAmount ?? 0);
  const autoRoundOff = values.autoRoundOff ?? previous.autoRoundOff ?? false;
  const signedTax = tdsTcsType === 'TDS' ? -tdsTcsAmount : tdsTcsType === 'TCS' ? tdsTcsAmount : 0;
  const { finalTotal, roundOff } = computeRoundOff(Math.max(0, subTotal + taxTotal + adjustment + signedTax), autoRoundOff);
  return { grandTotal: finalTotal, metadata: { adjustment, tdsTcsType, tdsTcsAmount, autoRoundOff, roundOff } };
}
