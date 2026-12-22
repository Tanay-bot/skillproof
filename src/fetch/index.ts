/**
 * Skill fetching: GitHub tarballs and local folders.
 *
 *   fetchSkill('anthropics/skills/skills/pdf')  -> downloads, validates, returns Skill
 *   fetchSkill('./my-skill')                    -> validates a local folder
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { downloadTarball, extractTarball, resolveDefaultBranch, resolveSkillFolder } from './github.js';
import { parseLocator } from './locator.js';
import { loadLocalSkill, validateSkillDir } from './validate.js';
import type { FetchResult } from '../core/types.js';

export interface FetchOptions {
  /** Git ref (branch, tag or commit). Overrides a ref in the locator. */
  ref?: string;
  /** Path inside the repository. Overrides a path in the locator. */
  path?: string;
  /** Keep the downloaded files in the temp folder after fetching. */
  keep?: boolean;
}

function encodeSubpath(subpath: string): string {
  return subpath.split('/').map(encodeURIComponent).join('/');
}

function encodeRefPath(ref: string): string {
  return ref.split('/').map(encodeURIComponent).join('/');
}

/**
 * Fetch a skill from GitHub or load it from a local folder.
 * The caller MUST call `cleanup()` when done (it is a no-op for local folders).
 */
export async function fetchSkill(input: string, options: FetchOptions = {}): Promise<FetchResult> {
  const locator = parseLocator(input, { ref: options.ref ?? null, path: options.path ?? null });

  if (locator.kind === 'local') {
    const skill = await loadLocalSkill(locator.path);
    return { skill, cleanup: async () => undefined };
  }

  const { owner, repo, subpath } = locator;
  const explicitRef = locator.ref;
  let ref: string;
  let isDefaultRef = false;
  if (explicitRef) {
    ref = explicitRef;
  } else {
    const branch = await resolveDefaultBranch(owner, repo);
    if (branch) {
      ref = branch;
    } else {
      // API unavailable (rate limit or network): codeload resolves HEAD on its own.
      ref = 'HEAD';
    }
    isDefaultRef = true;
  }

  const tempRoot = await mkdtemp(join(tmpdir(), 'skillproof-fetch-'));
  const cleanup = async (): Promise<void> => {
    await rm(tempRoot, { recursive: true, force: true }).catch(() => undefined);
  };

  try {
    const archivePath = join(tempRoot, 'archive.tar.gz');
    const extractDir = join(tempRoot, 'repo');
    await downloadTarball(owner, repo, ref, archivePath, { refsHeadsFallback: isDefaultRef });
    await extractTarball(archivePath, extractDir);
    const folder = resolveSkillFolder(extractDir, owner, repo, subpath);
    const sourceUrl = folder.subpath
      ? `https://github.com/${owner}/${repo}/tree/${encodeRefPath(ref)}/${encodeSubpath(folder.subpath)}`
      : `https://github.com/${owner}/${repo}/tree/${encodeRefPath(ref)}`;
    const skill = await validateSkillDir(folder.skillDir, {
      owner,
      repo,
      ref,
      subpath: folder.subpath,
      source: 'github',
      sourceUrl,
    });
    if (options.keep) {
      return { skill, cleanup: async () => undefined };
    }
    return { skill, cleanup };
  } catch (err) {
    if (!options.keep) await cleanup();
    throw err;
  }
}

export { parseLocator, normalizeSubpath, expandHome } from './locator.js';
export type { Locator, LocatorOptions } from './locator.js';
export { loadLocalSkill, validateSkillDir, parseSkillMeta, extractFrontmatter, findSkillMd, collectFiles } from './validate.js';
export type { SkillContext } from './validate.js';
export { resolveDefaultBranch, downloadTarball, extractTarball, listSkillDirs, resolveSkillFolder } from './github.js';
export type { ResolvedFolder } from './github.js';
