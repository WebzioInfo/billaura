import { computeRoundOff, salesTotals, savedSalesRoundOff } from './round-off.util';

describe('salesTotals', () => {
  it('applies TDS and adjustment before rounding and preserves the choice on edit', () => {
    const saved = salesTotals(100, 18, { adjustment: 0.7, tdsTcsType: 'TDS', tdsTcsAmount: 2, autoRoundOff: true });
    expect(saved.grandTotal).toBe(117);
    expect(saved.metadata.roundOff).toBe(0.3);
    expect(salesTotals(100, 18, {}, saved.metadata)).toEqual(saved);
    expect(salesTotals(100, 18, { autoRoundOff: false }, saved.metadata).grandTotal).toBe(116.7);
  });

  it('rounds after TCS and leaves legacy exact totals unchanged', () => {
    expect(salesTotals(100, 18, { tdsTcsType: 'TCS', tdsTcsAmount: 1.5, autoRoundOff: true }).grandTotal).toBe(120);
    expect(salesTotals(100, 18.75, {}).grandTotal).toBe(118.75);
  });
});

describe('computeRoundOff', () => {
  it('rounds 100.20 down to 100.00 with -0.20 adjustment', () => {
    expect(computeRoundOff(100.2, true)).toEqual({ roundOff: -0.2, finalTotal: 100 });
  });

  it('rounds 100.50 up to 101.00 with +0.50 adjustment', () => {
    expect(computeRoundOff(100.5, true)).toEqual({ roundOff: 0.5, finalTotal: 101 });
  });

  it('rounds 100.80 up to 101.00 with +0.20 adjustment', () => {
    expect(computeRoundOff(100.8, true)).toEqual({ roundOff: 0.2, finalTotal: 101 });
  });

  it('keeps 100.00 unchanged with 0 adjustment', () => {
    expect(computeRoundOff(100.0, true)).toEqual({ roundOff: 0, finalTotal: 100 });
  });

  it('preserves exact decimals when disabled', () => {
    expect(computeRoundOff(1180.7, false)).toEqual({ roundOff: 0, finalTotal: 1180.7 });
    expect(computeRoundOff(100.2, false)).toEqual({ roundOff: 0, finalTotal: 100.2 });
  });
});

describe('saved invoice round-off', () => {
  it('keeps a legacy posted total exact until Auto is explicitly selected', () => {
    const saved = savedSalesRoundOff(1101.69, 198.30, 1299.99);
    expect(saved).toEqual({ autoRoundOff: false, roundOff: 0 });
    expect(salesTotals(1101.69, 198.30, {}, saved).grandTotal).toBe(1299.99);
    const rounded = salesTotals(1101.69, 198.30, { autoRoundOff: true }, saved);
    expect(rounded).toMatchObject({ grandTotal: 1300, metadata: { autoRoundOff: true, roundOff: 0.01 } });
    expect(salesTotals(1101.69, 198.30, { autoRoundOff: false }, rounded.metadata).grandTotal).toBe(1299.99);
  });

  it('recognizes prior rounding without a flag and preserves manual offsets on unrelated edits', () => {
    expect(savedSalesRoundOff(100.80, 0, 101)).toEqual({ autoRoundOff: true, roundOff: 0.20 });
    expect(savedSalesRoundOff(100.80, 0, 100.85)).toEqual({ autoRoundOff: false, roundOff: 0.05 });
    expect(savedSalesRoundOff(8500, NaN, 10030)).toEqual({ autoRoundOff: false, roundOff: 0 });
    expect(salesTotals(100.80, 0, {}, { autoRoundOff: false, roundOff: 0.05 }).grandTotal).toBe(100.85);
    expect(salesTotals(100.80, 0, { autoRoundOff: false }, { roundOff: 0.05 }).grandTotal).toBe(100.80);
  });
});
