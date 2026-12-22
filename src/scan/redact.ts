/**
 * Evidence redaction and invisible-character detection.
 */
import { truncate } from '../core/util.js';

const INVISIBLE_ALL = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const INVISIBLE_ONE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/;
const BIDI = /[\u202A-\u202E\u2066-\u2069]/;
const TAG_CHARS = /[\u{E0000}-\u{E007F}]/u;

/** Remove zero-width, BOM and bidi control characters. */
export function stripInvisible(text: string): string {
  return String(text).replace(INVISIBLE_ALL, '');
}

export interface InvisibleHit {
  flagged: boolean;
  bidi: boolean;
  tagChars: boolean;
  count: number;
  /** Line with invisible characters removed, for evidence. */
  cleaned: string;
}

/**
 * Flags a line when it contains bidi override controls, Unicode tag
 * characters, or two or more zero-width / BOM characters. A single BOM-like
 * character can be accidental; two or more are treated as hidden content.
 */
export function findInvisible(line: string): InvisibleHit {
  const bidi = BIDI.test(line);
  const tagChars = TAG_CHARS.test(line);
  let count = 0;
  // Count with a stateless loop to avoid lastIndex surprises on shared regexes.
  for (const ch of line) {
    if (INVISIBLE_ONE.test(ch)) count++;
  }
  const flagged = bidi || tagChars || count >= 2;
  return { flagged, bidi, tagChars, count, cleaned: stripInvisible(line) };
}

/**
 * Short, safe excerpt used as finding evidence.
 * Masks token-like secrets, KEY=value pairs and long encoded runs.
 */
export function redactEvidence(text: string, max = 100): string {
  let s = stripInvisible(String(text)).replace(/\s+/g, ' ').trim();
  if (!s) return '';
  // Provider tokens, JWTs, cloud keys.
  s = s.replace(
    /\b(?:sk-[A-Za-z0-9_-]{6,}|gh[pousr]_[A-Za-z0-9]{6,}|github_pat_[A-Za-z0-9_]{6,}|xox[baprs]-[A-Za-z0-9-]{6,}|AKIA[0-9A-Z]{8,}|AIza[0-9A-Za-z_-]{10,}|eyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]*)/g,
    '***',
  );
  // KEY=value, TOKEN: value, PASSWORD=...
  s = s.replace(
    /((?:API_?KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIALS?|PRIVATE_KEY)\s*[=:]\s*['"]?)([^\s'"`,;&]{5,})/gi,
    '$1***',
  );
  // Long base64 / hex / encoded runs (leave short identifiers alone).
  s = s.replace(/[A-Za-z0-9+/]{28,}={0,2}/g, (m) => `${m.slice(0, 8)}…[redacted]`);
  return truncate(s, max);
}
