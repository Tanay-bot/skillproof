/**
 * GitHub download, safe tar extraction and skill folder discovery.
 */
import { createWriteStream, lstatSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import * as tar from 'tar';
import { REPO_URL } from '../core/config.js';
import { FetchError, SkillFormatError } from '../core/errors.js';
import { normalizeSubpath } from './locator.js';
import { findSkillMd } from './validate.js';

const USER_AGENT = `skillproof/0.1 (+${REPO_URL})`;
const API_TIMEOUT_MS = 20_000;
const DOWNLOAD_TIMEOUT_MS = 180_000;
const MAX_TARBALL_BYTES = 256 * 1024 * 1024;
const MAX_EXTRACTED_BYTES = 1024 * 1024 * 1024;
const ALLOWED_TAR_TYPES = new Set(['File', 'OldFile', 'Directory', 'ContiguousFile']);

export interface ResolvedFolder {
  skillDir: string;
  subpath: string | null;
}

function githubHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { 'User-Agent': USER_AGENT, ...extra };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

/** Encode a git ref for use in a URL path, keeping "/" separators. */
function encodeRefPath(ref: string): string {
  return ref.split('/').map(encodeURIComponent).join('/');
}

/**
 * Ask the GitHub API for the default branch.
 * Returns null when the lookup is unavailable (rate limit, network error, 5xx)
 * so the caller can fall back to codeload's "HEAD" ref.
 * Throws FetchError when the repository does not exist.
 */
export async function resolveDefaultBranch(owner: string, repo: string): Promise<string | null> {
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      headers: githubHeaders({ Accept: 'application/vnd.github+json' }),
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
      redirect: 'follow',
    });
  } catch {
    return null;
  }
  if (res.status === 404) {
    throw new FetchError(`Repository ${owner}/${repo} was not found on GitHub.`, {
      hint: 'Check the spelling, or pass a local folder such as ./my-skill.',
    });
  }
  if (res.status === 401) {
    throw new FetchError('GitHub rejected GITHUB_TOKEN (HTTP 401).', {
      hint: 'Check that the token is valid, or unset GITHUB_TOKEN to use public access.',
    });
  }
  if (!res.ok) return null;
  try {
    const data = (await res.json()) as { default_branch?: unknown };
    return typeof data.default_branch === 'string' && data.default_branch ? data.default_branch : null;
  } catch {
    return null;
  }
}

/** Download a repository tarball from codeload.github.com into destPath. */
export async function downloadTarball(
  owner: string,
  repo: string,
  ref: string,
  destPath: string,
  options: { refsHeadsFallback?: boolean } = {},
): Promise<void> {
  const candidates = options.refsHeadsFallback
    ? [encodeRefPath(ref), `refs/heads/${encodeRefPath(ref)}`]
    : [encodeRefPath(ref)];

  for (const candidate of candidates) {
    const url = `https://codeload.github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/tar.gz/${candidate}`;
    let res: Response;
    try {
      res = await fetch(url, {
        headers: githubHeaders(),
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
        redirect: 'follow',
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new FetchError(`Download of ${owner}/${repo}@${ref} timed out.`, { hint: 'Check your network connection and try again.' });
      }
      throw new FetchError(`Could not download ${owner}/${repo} from GitHub.`, {
        hint: 'Check your network connection and try again.',
        cause: err,
      });
    }
    if (res.status === 404) continue;
    if (res.status === 401 || res.status === 403) {
      // Drain the body so the connection can be reused.
      await res.arrayBuffer().catch(() => undefined);
      throw new FetchError(`GitHub denied access to ${owner}/${repo}@${ref} (HTTP ${res.status}).`, {
        hint: 'If the repository is private, set GITHUB_TOKEN to a token that can read it.',
      });
    }
    if (!res.ok) {
      await res.arrayBuffer().catch(() => undefined);
      throw new FetchError(`GitHub returned HTTP ${res.status} while downloading ${owner}/${repo}@${ref}.`, {
        hint: 'Try again in a moment, or check the ref.',
      });
    }
    const lengthHeader = Number(res.headers.get('content-length') ?? '');
    if (Number.isFinite(lengthHeader) && lengthHeader > MAX_TARBALL_BYTES) {
      throw new FetchError(
        `The archive for ${owner}/${repo} is too large (${Math.round(lengthHeader / 1024 / 1024)} MB; the limit is ${MAX_TARBALL_BYTES / 1024 / 1024} MB).`,
        { hint: 'Try a smaller repository, or use a local clone with skillproof check ./path.' },
      );
    }
    if (!res.body) {
      throw new FetchError(`GitHub returned an empty response for ${owner}/${repo}@${ref}.`, { hint: 'Try again in a moment.' });
    }
    try {
      const stream = Readable.fromWeb(res.body as unknown as Parameters<typeof Readable.fromWeb>[0]);
      await pipeline(stream, createWriteStream(destPath));
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new FetchError(`Download of ${owner}/${repo}@${ref} timed out.`, { hint: 'Check your network connection and try again.' });
      }
      throw new FetchError(`Download of ${owner}/${repo}@${ref} failed while writing the archive.`, {
        hint: 'Check free disk space and try again.',
        cause: err,
      });
    }
    return;
  }

  throw new FetchError(`Ref "${ref}" was not found in ${owner}/${repo}.`, {
    hint: 'Check the branch, tag or commit, or omit --ref to use the default branch.',
  });
}

/**
 * Extract a gzipped tarball into destDir. The top-level folder is stripped.
 * Links, devices and unsafe paths are skipped; the total size is capped.
 */
export async function extractTarball(archivePath: string, destDir: string): Promise<void> {
  mkdirSync(destDir, { recursive: true });
  let totalBytes = 0;
  let tooBig = false;

  await tar.x({
    file: archivePath,
    cwd: destDir,
    strip: 1,
    preservePaths: false,
    onwarn: () => undefined,
    filter: (entryPath, entry) => {
      const type = 'type' in entry ? entry.type : 'File';
      if (!ALLOWED_TAR_TYPES.has(type)) return false;
      if (entryPath.startsWith('/') || /^[A-Za-z]:[\\/]/.test(entryPath)) return false;
      if (entryPath.split(/[\\/]/).includes('..')) return false;
      if (type !== 'Directory') {
        const size = typeof entry.size === 'number' && Number.isFinite(entry.size) ? entry.size : 0;
        totalBytes += size;
        if (totalBytes > MAX_EXTRACTED_BYTES) {
          tooBig = true;
          return false;
        }
      }
      return true;
    },
  });

  if (tooBig) {
    throw new FetchError(`The repository content is too large to extract (limit ${MAX_EXTRACTED_BYTES / 1024 / 1024} MB).`, {
      hint: 'Try a smaller repository, or use a local clone with skillproof check ./path.',
    });
  }
}

/** Find every folder under root that contains a SKILL.md. Paths are relative; "" is root. */
export function listSkillDirs(root: string): string[] {
  const found: string[] = [];
  const walk = (absDir: string, relDir: string, depth: number): void => {
    if (depth > 12 || found.length > 200) return;
    if (findSkillMd(absDir)) found.push(relDir);
    let entries;
    try {
      entries = readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const childAbs = join(absDir, entry.name);
      let st;
      try {
        st = lstatSync(childAbs);
      } catch {
        continue;
      }
      if (st.isSymbolicLink() || !st.isDirectory()) continue;
      walk(childAbs, relDir ? `${relDir}/${entry.name}` : entry.name, depth + 1);
    }
  };
  walk(resolve(root), '', 0);
  found.sort();
  return found;
}

/**
 * Resolve which folder inside an extracted repository holds the skill.
 * With a subpath: use it. Without: root, then a unique nested match.
 */
export function resolveSkillFolder(extractDir: string, owner: string, repo: string, subpath: string | null): ResolvedFolder {
  const root = resolve(extractDir);
  const norm = normalizeSubpath(subpath);

  if (norm) {
    const candidate = resolve(root, ...norm.split('/'));
    if (candidate !== root && !candidate.startsWith(root + sep)) {
      throw new FetchError('Path must stay inside the repository: ".." is not allowed.', {
        hint: 'Use a path relative to the repository root, for example skills/pdf.',
      });
    }
    let st;
    try {
      st = lstatSync(candidate);
    } catch {
      throw new FetchError(`Folder "${norm}" was not found in ${owner}/${repo}.`, {
        hint: `Check the path inside the repository, for example ${owner}/${repo}/skills/<name>.`,
      });
    }
    if (st.isSymbolicLink() || !st.isDirectory()) {
      throw new FetchError(`Folder "${norm}" was not found in ${owner}/${repo}.`, {
        hint: `Check the path inside the repository, for example ${owner}/${repo}/skills/<name>.`,
      });
    }
    if (!findSkillMd(candidate)) {
      throw new FetchError(`No SKILL.md found in ${owner}/${repo}/${norm}.`, {
        hint: 'The folder must contain a SKILL.md file. Check the path, or omit it to search the whole repository.',
      });
    }
    return { skillDir: candidate, subpath: norm };
  }

  if (findSkillMd(root)) {
    return { skillDir: root, subpath: null };
  }

  const candidates = listSkillDirs(root).filter((c) => c !== '');
  if (candidates.length === 0) {
    throw new SkillFormatError(
      `No SKILL.md found in ${owner}/${repo}.`,
      'Check that the repository contains an Agent Skills folder with a SKILL.md file.',
    );
  }
  if (candidates.length === 1) {
    return { skillDir: join(root, ...candidates[0].split('/')), subpath: candidates[0] };
  }

  const shown = candidates.slice(0, 8).map((c) => `  ${owner}/${repo}/${c}`);
  const more = candidates.length > 8 ? `\n  ...and ${candidates.length - 8} more` : '';
  throw new SkillFormatError(
    `Found ${candidates.length} skills in ${owner}/${repo}. Pick one by adding its path.`,
    `Pass --path <path> or use one of these locators:\n${shown.join('\n')}${more}`,
  );
}
