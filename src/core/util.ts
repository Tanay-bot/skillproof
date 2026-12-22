/**
 * Small helpers used by more than one module. Keep this file dependency-free.
 */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Round to a fixed number of decimals and return a number (never -0). */
export function round(value: number, digits = 1): number {
  const f = 10 ** digits;
  const r = Math.round((value + Number.EPSILON) * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

/** "+18", "-12.5", "0" — trim trailing ".0". */
export function signed(value: number, digits = 1): string {
  const r = round(value, digits);
  const abs = Math.abs(r);
  const body = Number.isInteger(abs) ? String(abs) : abs.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
  if (r > 0) return `+${body}`;
  if (r < 0) return `-${body}`;
  return '0';
}

/** "82" or "1.4" — trim trailing zeros. */
export function num(value: number, digits = 1): string {
  const r = round(value, digits);
  const abs = Math.abs(r);
  if (Number.isInteger(abs)) return String(r);
  return r.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
}

/** Lowercase, ASCII, hyphen-separated. Always returns a non-empty slug. */
export function slugify(input: string): string {
  const s = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  return s || 'skill';
}

/** Length in Unicode code points. */
export function charLength(s: string): number {
  return [...s].length;
}

/** Truncate to max characters (code points) with a trailing marker. */
export function truncate(text: string, max: number, marker = '…'): string {
  if (max <= 0) return '';
  const chars = [...text];
  if (chars.length <= max) return text;
  return chars.slice(0, Math.max(0, max - marker.length)).join('') + marker;
}

/** ISO-8601 UTC timestamp without milliseconds: 2026-12-21T13:00:00Z */
export function isoSeconds(date: Date = new Date()): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** YYYY-MM-DD in UTC. */
export function dateOnly(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

/** "Dec 2026" for compact badges. */
export function monthLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** File-name safe version of a result id: "anthropics/pdf" -> "anthropics__pdf". */
export function idToFileName(id: string): string {
  return id.split('/').map((part) => slugify(part)).join('__');
}

/** Safe URL path for a result id. Both segments are slugified. */
export function idToPath(id: string): string {
  const parts = id.split('/').map((p) => slugify(p));
  if (parts.length === 1) return `unknown/${parts[0]}`;
  return `${parts[0]}/${parts[1]}`;
}

export interface ParsedId {
  owner: string;
  slug: string;
  path: string;
}

export function parseId(id: string): ParsedId {
  const path = idToPath(id);
  const [owner, slug] = path.split('/') as [string, string];
  return { owner, slug, path };
}

/** "1.4s", "820ms", "2m 05s" */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  const rest = Math.round(s % 60);
  return `${m}m ${String(rest).padStart(2, '0')}s`;
}

/** Escape text for HTML. Covers the five XML entities. */
export function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Escape text for XML (SVG). Same as HTML for our purposes. */
export function escapeXml(text: string): string {
  return escapeHtml(text);
}

/** Deterministic 32-bit hash (FNV-1a) for stable, non-security uses such as ordering. */
export function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Text width estimate for layout in monospace fonts. */
export function displayWidth(text: string): number {
  // Strip ANSI sequences.
  return text.replace(/\u001b\[[0-9;]*m/g, '').length;
}

/** Await a promise, ignoring a rejection after the timeout. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), ms);
    timer.unref?.();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(undefined);
      },
    );
  });
}
