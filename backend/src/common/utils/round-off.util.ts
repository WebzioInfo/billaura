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
  roundOff?: number;
}

export function salesTotals(subTotal: number, taxTotal: number, values: SalesAdjustments, previous: SalesAdjustments = {}) {
  const adjustment = Number(values.adjustment ?? previous.adjustment ?? 0);
  const tdsTcsType = values.tdsTcsType ?? previous.tdsTcsType ?? 'NONE';
  const tdsTcsAmount = Number(values.tdsTcsAmount ?? previous.tdsTcsAmount ?? 0);
  const autoRoundOff = values.autoRoundOff ?? previous.autoRoundOff ?? false;
  const signedTax = tdsTcsType === 'TDS' ? -tdsTcsAmount : tdsTcsType === 'TCS' ? tdsTcsAmount : 0;
  const exact = computeRoundOff(Math.max(0, subTotal + taxTotal + adjustment + signedTax), false).finalTotal;
  const manualRoundOff = values.roundOff ?? (values.autoRoundOff === undefined ? previous.roundOff : undefined) ?? 0;
  const { finalTotal } = computeRoundOff(Math.max(0, exact + (autoRoundOff ? 0 : manualRoundOff)), autoRoundOff);
  const roundOff = Number((finalTotal - exact).toFixed(2));
  return { grandTotal: finalTotal, metadata: { adjustment, tdsTcsType, tdsTcsAmount, autoRoundOff, roundOff } };
}

/** Recover the saved setting for invoices issued before it was stored explicitly. */
export function savedSalesRoundOff(subTotal: number, taxTotal: number, grandTotal: number, metadata: SalesAdjustments = {}) {
  const exact = salesTotals(subTotal, taxTotal, { ...metadata, autoRoundOff: false, roundOff: 0 }).grandTotal;
  const difference = Number((grandTotal - exact).toFixed(2));
  const roundOff = metadata.roundOff ?? (Math.abs(difference) <= 0.5 ? difference : 0);
  const autoRoundOff = metadata.autoRoundOff ?? (roundOff !== 0 && grandTotal === Math.round(exact));
  return { autoRoundOff, roundOff };
}
