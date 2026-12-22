/**
 * Display formatting for the static site. All numbers come from ResultDocument
 * files; nothing here invents data.
 */
import { num, round, signed } from '../../src/core/util.js';

/** "+26.7 pp", "-4 pp", "0 pp" */
export function pp(value: number, digits = 1): string {
  const s = signed(value, digits);
  return s === '0' ? '0 pp' : `${s} pp`;
}

/** 0.667 -> "66.7%" */
export function pct(rate: number, digits = 1): string {
  if (!Number.isFinite(rate)) return '—';
  return `${num(round(rate * 100, digits), digits)}%`;
}

/** "+23.3%" | "—" (null means the baseline was zero or data is missing) */
export function signedPct(value: number | null, digits = 1): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const s = signed(value, digits);
  return s === '0' ? '0%' : `${s}%`;
}

/** "+3.4s" | "-0.2s" | "—" */
export function signedSeconds(value: number | null, digits = 1): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const s = signed(value, digits);
  return s === '0' ? '0s' : `${s}s`;
}

/** 1234 -> "1,234" */
export function fmtInt(value: number): string {
  const n = Math.round(value);
  return n.toLocaleString('en-US');
}

/** 18432 -> "18.0 KB" */
export function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** 45.7 -> "45.7s" */
export function seconds(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '—';
  return `${num(round(value, digits), digits)}s`;
}

/** Choose singular or plural noun. */
export function plural(count: number, one: string, many = `${one}s`): string {
  return count === 1 ? one : many;
}

/** Two-digit rank: 1 -> "01". */
export function rank2(n: number): string {
  return String(n).padStart(2, '0');
}

/** A compact human duration from seconds for page copy (e.g. 243 -> "4m 03s"). */
export function compactSeconds(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value < 60) return `${num(round(value, 1), 1)}s`;
  const m = Math.floor(value / 60);
  const s = Math.round(value % 60);
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

/** Normalise a CSS class suffix. */
export function slugClass(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Tone for a cost delta: an increase is costly (bad), a saving is good, zero is flat. */
export function deltaTone(value: number | null): 'good' | 'bad' | 'flat' {
  if (value === null || !Number.isFinite(value) || Math.abs(value) < 0.05) return 'flat';
  return value < 0 ? 'good' : 'bad';
}
