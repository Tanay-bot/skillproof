/**
 * Statistics for Skillproof impact estimates.
 *
 * - Wilson score interval for one proportion.
 * - Newcombe (1998) method 10 ("hybrid score") interval for the difference
 *   between two independent proportions.
 *
 * All functions are pure and never return NaN, Infinity or -0.
 */
import { clamp, round } from '../core/util.js';

/** Two-sided 95% standard normal quantile. */
export const Z_95 = 1.959963984540054;

/** Standard normal quantile for a two-sided confidence level (e.g. 0.95 -> 1.95996). */
export function zForLevel(level = 0.95): number {
  if (!Number.isFinite(level) || level <= 0 || level >= 1) {
    throw new RangeError(`Confidence level must be between 0 and 1, got ${level}`);
  }
  return qnorm(1 - (1 - level) / 2);
}

/**
 * Inverse of the standard normal CDF (Acklam's rational approximation).
 * Relative error is below 1.2e-9 across (0, 1).
 */
export function qnorm(p: number): number {
  if (!Number.isFinite(p) || p <= 0 || p >= 1) {
    throw new RangeError(`qnorm: p must be in (0, 1), got ${p}`);
  }

  // Coefficients for the central region.
  const a1 = -3.969683028665376e1;
  const a2 = 2.209460984245205e2;
  const a3 = -2.759285104469687e2;
  const a4 = 1.38357751867269e2;
  const a5 = -3.066479806614716e1;
  const a6 = 2.506628277459239;

  const b1 = -5.447609879822406e1;
  const b2 = 1.615858368580409e2;
  const b3 = -1.556989798598866e2;
  const b4 = 6.680131188771972e1;
  const b5 = -1.328068155288572e1;

  // Coefficients for the tail regions.
  const c1 = -7.784894002430293e-3;
  const c2 = -3.223964580411365e-1;
  const c3 = -2.400758277161838;
  const c4 = -2.549732539343734;
  const c5 = 4.374664141464968;
  const c6 = 2.938163982698783;

  const d1 = 7.784695709041462e-3;
  const d2 = 3.224671290700398e-1;
  const d3 = 2.445134137142996;
  const d4 = 3.754408661907416;

  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) / ((((d1 * q + d2) * q + d3) * q + d4) * q + 1);
  }
  if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    return (
      ((((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6) * q) /
      (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1)
    );
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) / ((((d1 * q + d2) * q + d3) * q + d4) * q + 1);
}

/**
 * Wilson score interval for a binomial proportion.
 * Returns unrounded bounds in [0, 1]. With no runs, returns [0, 1] (maximum uncertainty).
 */
export function wilsonInterval(successes: number, n: number, z: number = Z_95): { low: number; high: number } {
  const runs = Number.isFinite(n) ? Math.floor(n) : 0;
  if (runs <= 0) return { low: 0, high: 1 };
  const zz = Number.isFinite(z) && z > 0 ? z : Z_95;
  const s = clamp(Number.isFinite(successes) ? successes : 0, 0, runs);
  const p = s / runs;
  const z2 = zz * zz;
  const denom = 1 + z2 / runs;
  const center = (p + z2 / (2 * runs)) / denom;
  const margin = (zz / denom) * Math.sqrt((p * (1 - p)) / runs + z2 / (4 * runs * runs));
  return {
    low: s === 0 ? 0 : clamp(center - margin, 0, 1),
    high: s === runs ? 1 : clamp(center + margin, 0, 1),
  };
}

/**
 * Newcombe (1998) method 10 confidence interval for the difference between two
 * independent proportions: (skill - baseline) in percentage points.
 * Returned values are rounded to 2 decimals. With no runs on either side,
 * returns zeros.
 */
export function newcombeDifference(
  skillSuccesses: number,
  skillRuns: number,
  baseSuccesses: number,
  baseRuns: number,
  level = 0.95,
): { deltaPp: number; ciLowPp: number; ciHighPp: number } {
  const n1 = Number.isFinite(skillRuns) ? Math.floor(skillRuns) : 0;
  const n0 = Number.isFinite(baseRuns) ? Math.floor(baseRuns) : 0;
  if (n1 <= 0 || n0 <= 0) return { deltaPp: 0, ciLowPp: 0, ciHighPp: 0 };

  const z = zForLevel(level);
  const s1 = clamp(Number.isFinite(skillSuccesses) ? skillSuccesses : 0, 0, n1);
  const s0 = clamp(Number.isFinite(baseSuccesses) ? baseSuccesses : 0, 0, n0);
  const p1 = s1 / n1;
  const p0 = s0 / n0;
  const w1 = wilsonInterval(s1, n1, z);
  const w0 = wilsonInterval(s0, n0, z);

  const d = p1 - p0;
  const lower = d - Math.sqrt((p1 - w1.low) ** 2 + (w0.high - p0) ** 2);
  const upper = d + Math.sqrt((w1.high - p1) ** 2 + (p0 - w0.low) ** 2);

  return {
    deltaPp: round(clamp(d * 100, -100, 100), 2),
    ciLowPp: round(clamp(lower * 100, -100, 100), 2),
    ciHighPp: round(clamp(upper * 100, -100, 100), 2),
  };
}
