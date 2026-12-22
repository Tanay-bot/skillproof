/**
 * Shared helpers for agent adapters: shell quoting, binary discovery,
 * tolerant JSON / NDJSON parsing and log handling.
 */
import { spawnSync } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import type { ExecResult, RunResult } from '../../core/types.js';

/** Adapter logs are capped at this many characters (the runner truncates further). */
export const ADAPTER_LOG_LIMIT = 8000;

/** Quote one argument for a POSIX shell (single-quote escaping). */
export function shellQuote(arg: string): string {
  if (arg.length === 0) return "''";
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

/** Build a POSIX shell command line from a binary and its arguments. */
export function buildCommand(bin: string, args: Array<string | number>): string {
  return [bin, ...args.map((a) => String(a))].map(shellQuote).join(' ');
}

function isExecutableFile(path: string): boolean {
  try {
    const st = statSync(path);
    if (!st.isFile()) return false;
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** Find an executable on PATH (or return it when it is already a path). */
export function findBinary(name: string, env: NodeJS.ProcessEnv = process.env): string | null {
  if (name.includes('/')) return isExecutableFile(name) ? name : null;
  const pathValue = env.PATH ?? '';
  for (const dir of pathValue.split(delimiter)) {
    if (!dir) continue;
    const candidate = join(dir, name);
    if (isExecutableFile(candidate)) return candidate;
  }
  return null;
}

/** Ask a CLI for its version. Never throws; returns undefined on failure. */
export function probeVersion(bin: string, args: string[] = ['--version']): string | undefined {
  try {
    const res = spawnSync(bin, args, {
      encoding: 'utf8',
      timeout: 3000,
      env: { ...process.env, NO_COLOR: '1' },
    });
    if (res.error) return undefined;
    const text = `${res.stdout ?? ''}\n${res.stderr ?? ''}`;
    const line = text
      .replace(/\u001b\[[0-9;]*m/g, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0);
    if (!line) return undefined;
    return line.length > 80 ? `${line.slice(0, 77)}...` : line;
  } catch {
    return undefined;
  }
}

/** "default", "", or whitespace means: let the CLI pick its own model. */
export function customModel(model: string | undefined | null): string | null {
  if (typeof model !== 'string') return null;
  const trimmed = model.trim();
  if (!trimmed || trimmed.toLowerCase() === 'default') return null;
  return trimmed;
}

/** Finite, non-negative number or 0. */
export function nonNegNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

/** Round to a fixed number of decimals without -0. */
export function roundTo(value: number, digits = 2): number {
  const f = 10 ** digits;
  const r = Math.round((value + Number.EPSILON) * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

/** Unknown -> plain object or null. */
export function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** First non-empty string among the values. */
export function firstString(...values: unknown[]): string | undefined {
  for (const v of values) {
    if (typeof v === 'string' && v.trim().length > 0) return v;
  }
  return undefined;
}

/** Error -> short message. */
export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Join non-empty log parts and cap the result at `max` characters. */
export function clampLog(parts: Array<string | null | undefined>, max: number = ADAPTER_LOG_LIMIT): string {
  const text = parts
    .map((p) => (p ?? '').replace(/\r\n/g, '\n').trimEnd())
    .filter((p) => p.trim().length > 0)
    .join('\n');
  if (text.length <= max) return text;
  const head = Math.max(0, max - 2800);
  return `${text.slice(0, head)}\n...[log truncated]...\n${text.slice(-2700)}`;
}

/** Try to parse a JSON object string. */
function tryParseObject(text: string): Record<string, unknown> | null {
  try {
    return asRecord(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Return the substring of a balanced `{...}` object that starts at `start`. */
function sliceBalancedObject(text: string, start: number): string | null {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

/**
 * Find the last JSON object in mixed output (whole text, single lines, then
 * balanced-brace scan from the end). Tolerates warnings printed before JSON.
 */
export function findLastJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = (text ?? '').trim();
  if (!trimmed) return null;

  const whole = tryParseObject(trimmed);
  if (whole) return whole;

  const lines = trimmed.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = (lines[i] ?? '').trim();
    if (!line.startsWith('{') || !line.endsWith('}')) continue;
    const parsed = tryParseObject(line);
    if (parsed) return parsed;
  }

  let searchEnd = trimmed.length;
  for (let attempt = 0; attempt < 25; attempt++) {
    const start = trimmed.lastIndexOf('{', searchEnd - 1);
    if (start < 0) break;
    const candidate = sliceBalancedObject(trimmed, start);
    if (candidate) {
      const parsed = tryParseObject(candidate);
      if (parsed) return parsed;
    }
    searchEnd = start;
  }
  return null;
}

export interface NdjsonResult {
  /** Parsed JSON objects, in output order. */
  events: Record<string, unknown>[];
  /** Lines that were not JSON (warnings, plain logs). */
  noise: string[];
}

/** Tolerant NDJSON parser: keeps JSON objects on any line, ignores other text. */
export function parseNdjson(text: string): NdjsonResult {
  const events: Record<string, unknown>[] = [];
  const noise: string[] = [];
  for (const rawLine of (text ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('{')) {
      const parsed = tryParseObject(line);
      if (parsed) {
        events.push(parsed);
        continue;
      }
    }
    if (line.includes('{')) {
      const embedded = findLastJsonObject(line);
      if (embedded) {
        events.push(embedded);
        continue;
      }
    }
    noise.push(line);
  }
  return { events, noise };
}

/** One-line summary header placed at the top of adapter logs. */
export function metricsLine(adapter: string, fields: Record<string, string | number | boolean | null | undefined>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    parts.push(`${key}=${typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value)}`);
  }
  return `[${adapter}] ${parts.join(' ')}`;
}

/** Failure result used when the agent process could not be started at all. */
export function failureResult(message: string, extra: { timedOut?: boolean; log?: string } = {}): RunResult {
  return {
    success: false,
    tokensIn: 0,
    tokensOut: 0,
    steps: 0,
    seconds: 0,
    log: clampLog([extra.log ?? '', message]),
    timedOut: extra.timedOut ?? false,
    error: message,
  };
}

/** Tail helper for stderr / raw output in logs. */
export function tail(text: string | undefined | null, max = 1200): string {
  const t = (text ?? '').trim();
  if (!t) return '';
  return t.length <= max ? t : `...${t.slice(-max)}`;
}

/** Type guard helper for ExecResult-like objects (used by tests). */
export function isExecResult(value: unknown): value is ExecResult {
  const r = asRecord(value);
  return !!r && typeof r.exitCode === 'number' && typeof r.stdout === 'string' && typeof r.stderr === 'string';
}
