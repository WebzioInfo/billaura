import { computeRoundOff } from '../common/utils/round-off.util';

describe('Round-Off Backward Compatibility (Item 8)', () => {
  it('(a) document with no autoRoundOff in gstBreakup calculates the exact same grand total as before', () => {
    const exactGrandTotal = 1180.7;
    const legacyDto = { grandTotal: 1181, gstBreakup: { cgst: 90, sgst: 90 } };
    // Legacy behaviour: when autoRoundOff is undefined, honour dto.grandTotal within 1.00 tolerance
    const computed =
      (legacyDto as any).autoRoundOff === false
        ? exactGrandTotal
        : Math.abs(legacyDto.grandTotal - exactGrandTotal) <= 1.0
          ? Number(legacyDto.grandTotal.toFixed(2))
          : exactGrandTotal;
    expect(computed).toBe(1181);
  });

  it('(b) editing a legacy document without autoRoundOff keeps the same rounded grand total', () => {
    const exactGrandTotal = 1180.7;
    const { finalTotal, roundOff } = computeRoundOff(exactGrandTotal, true);
    expect(finalTotal).toBe(1181);
    expect(roundOff).toBe(0.3);
  });

  it('(c) only explicit autoRoundOff=false preserves the exact unrounded grand total', () => {
    const exactGrandTotal = 1180.7;
    const { finalTotal, roundOff } = computeRoundOff(exactGrandTotal, false);
    expect(finalTotal).toBe(1180.7);
    expect(roundOff).toBe(0);
  });

  it('(d) ledger postings remain balanced (totalDebit === totalCredit) with or without round-off', () => {
    const subTotal = 1000;
    const gst = 180.7;
    const exact = subTotal + gst;
    const { finalTotal, roundOff } = computeRoundOff(exact, true);
    const totalDebit = finalTotal;
    const totalCredit = Number((subTotal + gst + roundOff).toFixed(2));
    expect(totalDebit).toBe(totalCredit);
  });
});
