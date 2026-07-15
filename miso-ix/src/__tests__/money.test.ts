import { describe, expect, it } from 'vitest';
import { allocateProRata, percentOf, usd } from '../money.js';

describe('usd', () => {
  it('converts dollars to integer cents', () => {
    expect(usd(7_000)).toBe(700_000);
    expect(usd(0.01)).toBe(1);
  });
});

describe('percentOf', () => {
  it('computes integer percentages exactly', () => {
    expect(percentOf(usd(50_000_000), 20)).toBe(usd(10_000_000));
    expect(percentOf(usd(50_000_000), 10)).toBe(usd(5_000_000));
  });

  it('rounds half-up on fractional cents', () => {
    expect(percentOf(3, 50)).toBe(2); // 1.5 → 2
    expect(percentOf(1, 30)).toBe(0); // 0.3 → 0
  });

  it('rejects non-integer amounts and negative percents', () => {
    expect(() => percentOf(10.5, 20)).toThrow(RangeError);
    expect(() => percentOf(usd(100), -5)).toThrow(RangeError);
  });
});

describe('allocateProRata', () => {
  it('always sums exactly to the total (largest remainder)', () => {
    const shares = allocateProRata(100, [1, 1, 1]);
    expect(shares.reduce((sum, s) => sum + s, 0)).toBe(100);
    expect(shares).toEqual([34, 33, 33]); // first index wins the remainder tie-break
  });

  it('gives zero-weight entries a zero share', () => {
    expect(allocateProRata(usd(100), [0, 2, 0])).toEqual([0, usd(100), 0]);
  });

  it('is deterministic across repeated calls', () => {
    const weights = [22, 18, 7.3, 0, 41.55];
    const first = allocateProRata(999_999_999, weights);
    for (let i = 0; i < 5; i += 1) {
      expect(allocateProRata(999_999_999, weights)).toEqual(first);
    }
  });

  it('rejects all-zero weights — there is no cost causation to allocate', () => {
    expect(() => allocateProRata(usd(100), [0, 0])).toThrow(RangeError);
  });

  it('rejects negative totals and weights', () => {
    expect(() => allocateProRata(-1, [1])).toThrow(RangeError);
    expect(() => allocateProRata(usd(100), [-1, 2])).toThrow(RangeError);
  });
});
