/**
 * Locator parsing for `skillproof check|scan <locator>`.
 *
 * Accepted forms:
 *   owner/repo
 *   owner/repo/sub/path
 *   owner/repo@ref
 *   owner/repo/sub/path@ref
 *   https://github.com/owner/repo[/tree/<ref>[/<path>]]
 *   https://github.com/owner/repo/blob/<ref>/<path>/SKILL.md
 *   local folders: ".", "./x", "../x", "/abs/x", "~/x", "file:///abs/x", or any existing directory
 */
import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FetchError } from '../core/errors.js';

export type Locator =
  | { kind: 'github'; owner: string; repo: string; subpath: string | null; ref: string | null }
  | { kind: 'local'; path: string };

export interface LocatorOptions {
  ref?: string | null;
  path?: string | null;
}

const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const LOCAL_HINT = 'Use owner/repo, owner/repo/sub/path, or a local folder such as ./my-skill.';

function fail(message: string, hint: string = LOCAL_HINT): never {
  throw new FetchError(message, { hint });
}

/** Expand a leading "~" to the home folder. Other paths pass through unchanged. */
export function expandHome(input: string): string {
  if (input === '~') return homedir();
  if (input.startsWith('~/') || input.startsWith('~\\')) return resolve(homedir(), input.slice(2));
  return input;
}

/** Normalize a repository sub path. Returns null for empty input, throws on "..". */
export function normalizeSubpath(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).trim().replace(/\\/g, '/');
  if (!cleaned) return null;
  const out: string[] = [];
  for (const seg of cleaned.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      throw new FetchError('Path must stay inside the repository: ".." is not allowed.', {
        hint: 'Use a path relative to the repository root, for example skills/pdf.',
      });
    }
    out.push(seg);
  }
  return out.length > 0 ? out.join('/') : null;
}

function cleanRef(raw: string | null | undefined, label: string): string | null {
  if (raw === null || raw === undefined) return null;
  const r = String(raw).trim();
  if (!r) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\s\u0000-\u001f\u007f]/.test(r)) {
    fail(`Invalid ${label} "${r}": a git ref can not contain spaces or control characters.`, 'Use a branch, tag or commit name, for example main or v1.0.0.');
  }
  if (r.includes('..')) {
    fail(`Invalid ${label} "${r}": a git ref can not contain "..".`, 'Use a branch, tag or commit name, for example main or v1.0.0.');
  }
  return r;
}

function stripGitSuffix(repo: string): string {
  return repo.replace(/\.git$/i, '');
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function checkName(value: string, label: string): string {
  if (!NAME_RE.test(value)) {
    fail(`"${value}" is not a valid GitHub ${label} name.`);
  }
  return value;
}

function parseGithubUrl(raw: string): { owner: string; repo: string; ref: string | null; subpath: string | null } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    fail(`Could not parse the URL: ${raw}`);
  }
  const host = url.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') {
    fail(`Unsupported host "${url.hostname}". Only GitHub and local folders are supported.`, 'Use a https://github.com/owner/repo URL or a local folder such as ./my-skill.');
  }
  const parts = url.pathname.split('/').filter(Boolean).map(safeDecode);
  if (parts.length < 2) {
    fail(`The GitHub URL does not contain an owner and a repository: ${raw}`, 'Use https://github.com/owner/repo or https://github.com/owner/repo/tree/<ref>/<path>.');
  }
  const owner = checkName(parts[0], 'owner');
  const repo = checkName(stripGitSuffix(parts[1]), 'repository');
  if (parts.length === 2) return { owner, repo, ref: null, subpath: null };

  const marker = parts[2];
  if (marker === 'tree' || marker === 'blob') {
    if (parts.length < 4) {
      fail(`The GitHub URL is missing the ref: ${raw}`, 'Use https://github.com/owner/repo/tree/<ref>/<path>.');
    }
    const ref = cleanRef(parts[3], 'ref');
    let rest = parts.slice(4);
    if (marker === 'blob' && rest.length > 0 && rest[rest.length - 1].toLowerCase() === 'skill.md') {
      rest = rest.slice(0, -1);
    }
    const subpath = rest.length > 0 ? normalizeSubpath(rest.join('/')) : null;
    return { owner, repo, ref, subpath };
  }
  fail(`Unsupported GitHub URL: ${raw}`, 'Use https://github.com/owner/repo or https://github.com/owner/repo/tree/<ref>/<path>.');
}

function parseGithubShort(raw: string): { owner: string; repo: string; ref: string | null; subpath: string | null } {
  let body = raw;
  let ref: string | null = null;
  const at = raw.lastIndexOf('@');
  if (at !== -1) {
    body = raw.slice(0, at);
    const refPart = raw.slice(at + 1);
    if (!refPart.trim()) {
      fail(`Missing ref after "@" in "${raw}".`, 'Example: owner/repo@v1.0.0 or owner/repo/sub/path@main.');
    }
    ref = cleanRef(refPart, 'ref');
  }
  const segs = body.split('/').filter((s) => s !== '');
  if (segs.length < 2) {
    fail(`Could not understand the locator "${raw}".`, LOCAL_HINT);
  }
  const owner = checkName(segs[0], 'owner');
  const repo = checkName(stripGitSuffix(segs[1]), 'repository');
  const subpath = segs.length > 2 ? normalizeSubpath(segs.slice(2).join('/')) : null;
  return { owner, repo, ref, subpath };
}

/**
 * Parse a skill locator. `options.ref` and `options.path` override values found
 * in the locator itself.
 */
export function parseLocator(input: string, options: LocatorOptions = {}): Locator {
  if (typeof input !== 'string' || input.trim() === '') {
    fail('No skill locator given.', 'Pass owner/repo or a local folder, for example: skillproof check ./my-skill');
  }
  const raw = input.trim();
  const optRef = cleanRef(options.ref, 'ref');
  const optPath = normalizeSubpath(options.path);

  // file:// URLs are local folders.
  if (/^file:\/\//i.test(raw)) {
    let p: string;
    try {
      p = fileURLToPath(raw);
    } catch {
      fail(`Invalid file URL: ${raw}`, 'Use a plain path such as ./my-skill.');
    }
    return { kind: 'local', path: p };
  }

  // Any other URL must be GitHub.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    const gh = parseGithubUrl(raw);
    return { kind: 'github', owner: gh.owner, repo: gh.repo, ref: optRef ?? gh.ref, subpath: optPath ?? gh.subpath };
  }

  // Explicit local forms.
  if (
    raw === '.' ||
    raw === '..' ||
    raw.startsWith('./') ||
    raw.startsWith('../') ||
    raw.startsWith('/') ||
    raw === '~' ||
    raw.startsWith('~/') ||
    raw.startsWith('~\\')
  ) {
    return { kind: 'local', path: resolve(expandHome(raw)) };
  }

  // An existing directory wins over the owner/repo form.
  const asLocal = resolve(expandHome(raw));
  try {
    if (existsSync(asLocal) && statSync(asLocal).isDirectory()) {
      return { kind: 'local', path: asLocal };
    }
  } catch {
    // Fall through to the GitHub parser.
  }

  const gh = parseGithubShort(raw);
  return { kind: 'github', owner: gh.owner, repo: gh.repo, ref: optRef ?? gh.ref, subpath: optPath ?? gh.subpath };
}
