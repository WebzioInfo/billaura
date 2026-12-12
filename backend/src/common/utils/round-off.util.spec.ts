import { computeRoundOff } from './round-off.util';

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
