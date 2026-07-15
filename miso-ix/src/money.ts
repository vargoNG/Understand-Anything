import type { Cents } from './types.js';

/** Throws unless `value` is a safe integer (i.e. valid integer cents). */
export function assertCents(value: number, label = 'amount'): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be integer cents, got ${value}`);
  }
}

/** Converts whole-or-fractional US dollars to integer cents (half-up). */
export function usd(dollars: number): Cents {
  if (!Number.isFinite(dollars)) {
    throw new RangeError(`dollars must be finite, got ${dollars}`);
  }
  const cents = Math.round(dollars * 100);
  assertCents(cents, 'usd(dollars) result');
  return cents;
}

/**
 * Integer percentage of an amount with half-up rounding, computed in exact
 * integer arithmetic so results never drift with float error.
 */
export function percentOf(amount: Cents, percent: number): Cents {
  assertCents(amount, 'amount');
  if (!Number.isInteger(percent) || percent < 0) {
    throw new RangeError(`percent must be a non-negative integer, got ${percent}`);
  }
  const product = amount * percent;
  assertCents(product, 'percentOf intermediate');
  const quotient = Math.trunc(product / 100);
  const remainder = product - quotient * 100;
  return remainder * 2 >= 100 ? quotient + 1 : quotient;
}

/**
 * Splits `totalCents` across `weights` pro-rata using the largest-remainder
 * method, so the shares always sum exactly to the total and the result is
 * deterministic (ties broken by lower index). This is the arithmetic core
 * of every §6.1.1.1.10 allocation method (p64–67).
 */
export function allocateProRata(totalCents: Cents, weights: readonly number[]): Cents[] {
  assertCents(totalCents, 'totalCents');
  if (totalCents < 0) {
    throw new RangeError(`totalCents must be non-negative, got ${totalCents}`);
  }
  if (weights.length === 0) {
    throw new RangeError('weights must be non-empty');
  }
  for (const w of weights) {
    if (!Number.isFinite(w) || w < 0) {
      throw new RangeError(`weights must be finite and non-negative, got ${w}`);
    }
  }
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  if (totalWeight <= 0) {
    throw new RangeError('at least one weight must be positive (no cost causation to allocate)');
  }

  const raw = weights.map((w) => (w / totalWeight) * totalCents);
  const shares = raw.map(Math.floor);
  let remaining = totalCents - shares.reduce((sum, s) => sum + s, 0);

  const byRemainder = raw
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);

  for (const { index } of byRemainder) {
    if (remaining <= 0) break;
    shares[index] += 1;
    remaining -= 1;
  }
  return shares;
}
