/**
 * Agent Skills format validation and local folder loading.
 *
 * A skill is a folder with a SKILL.md file. SKILL.md starts with YAML
 * frontmatter between --- lines and must define `name` and `description`.
 */
import { closeSync, lstatSync, openSync, readFileSync, readSync, readdirSync } from 'node:fs';
import type { Dirent } from 'node:fs';
import { join, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { FetchError, SkillFormatError } from '../core/errors.js';
import type { Skill, SkillFile, SkillMeta, SourceKind } from '../core/types.js';
import { charLength, isoSeconds, slugify } from '../core/util.js';
import { expandHome } from './locator.js';

export interface SkillContext {
  owner: string | null;
  repo: string | null;
  ref: string | null;
  subpath: string | null;
  source: SourceKind;
  sourceUrl: string | null;
}

const MAX_NAME = 64;
const MAX_DESCRIPTION = 1024;
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FRONTMATTER_HINT = 'SKILL.md must start with a YAML frontmatter block between --- lines, with name and description.';
const NAME_HINT = 'Use lowercase letters, digits and single hyphens, 1-64 characters, for example my-skill.';

/** Split SKILL.md into frontmatter text and body. Throws SkillFormatError when malformed. */
export function extractFrontmatter(text: string): { raw: string; body: string } {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = src.split(/\r?\n/);
  if (lines.length === 0 || lines[0].trimEnd() !== '---') {
    throw new SkillFormatError('SKILL.md has no YAML frontmatter.', FRONTMATTER_HINT);
  }
  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    const t = lines[i].trimEnd();
    if (t === '---' || t === '...') {
      end = i;
      break;
    }
  }
  if (end === -1) {
    throw new SkillFormatError('SKILL.md frontmatter is not closed.', 'Close the frontmatter with a line that contains only ---.');
  }
  return { raw: lines.slice(1, end).join('\n'), body: lines.slice(end + 1).join('\n') };
}

function optionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const t = value.trim();
  return t ? t : undefined;
}

/** Parse and validate SKILL.md frontmatter. Returns the normalized metadata. */
export function parseSkillMeta(skillMd: string, fileLabel = 'SKILL.md'): SkillMeta {
  const { raw } = extractFrontmatter(skillMd);
  let data: unknown;
  try {
    data = parseYaml(raw);
  } catch (err) {
    const firstLine = err instanceof Error ? err.message.split('\n')[0].trim() : String(err);
    throw new SkillFormatError(`${fileLabel} frontmatter is not valid YAML: ${firstLine}`, 'Check the frontmatter for indentation or quoting mistakes.');
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new SkillFormatError(`${fileLabel} frontmatter must be a YAML mapping with name and description.`, FRONTMATTER_HINT);
  }
  const fm = data as Record<string, unknown>;

  // --- name -------------------------------------------------------------
  const rawName = fm.name;
  if (rawName === undefined || rawName === null) {
    throw new SkillFormatError(`${fileLabel} frontmatter is missing the required field "name".`, NAME_HINT);
  }
  if (typeof rawName !== 'string') {
    throw new SkillFormatError(`Skill name must be a string, not ${Array.isArray(rawName) ? 'a list' : typeof rawName}.`, NAME_HINT);
  }
  const name = rawName.trim();
  if (name.length === 0) {
    throw new SkillFormatError(`${fileLabel} frontmatter field "name" is empty.`, NAME_HINT);
  }
  if (charLength(name) > MAX_NAME) {
    throw new SkillFormatError(`Skill name is too long (${charLength(name)} characters; the limit is ${MAX_NAME}).`, NAME_HINT);
  }
  if (name !== name.toLowerCase()) {
    throw new SkillFormatError(`Skill name "${name}" must be lowercase.`, NAME_HINT);
  }
  if (name.startsWith('-') || name.endsWith('-') || name.includes('--')) {
    throw new SkillFormatError(`Skill name "${name}" can not start or end with a hyphen or contain "--".`, NAME_HINT);
  }
  if (!NAME_PATTERN.test(name)) {
    throw new SkillFormatError(`Skill name "${name}" has characters that are not allowed.`, NAME_HINT);
  }

  // --- description ------------------------------------------------------
  const rawDescription = fm.description;
  if (rawDescription === undefined || rawDescription === null) {
    throw new SkillFormatError(`${fileLabel} frontmatter is missing the required field "description".`, 'Add a description of what the skill does and when to use it (up to 1024 characters).');
  }
  if (typeof rawDescription !== 'string') {
    throw new SkillFormatError(`Skill description must be a string, not ${Array.isArray(rawDescription) ? 'a list' : typeof rawDescription}.`, 'Quote the description if it contains a colon.');
  }
  const description = rawDescription.trim();
  if (description.length === 0) {
    throw new SkillFormatError(`${fileLabel} frontmatter field "description" is empty.`, 'Describe what the skill does and when to use it (up to 1024 characters).');
  }
  if (charLength(description) > MAX_DESCRIPTION) {
    throw new SkillFormatError(`Skill description is too long (${charLength(description)} characters; the limit is ${MAX_DESCRIPTION}).`, 'Keep the description short and move details into the SKILL.md body.');
  }

  const meta: SkillMeta = { name, description };

  const license = optionalString(fm.license);
  if (license) meta.license = license;

  if (typeof fm.version === 'string' && fm.version.trim()) meta.version = fm.version.trim();
  else if (typeof fm.version === 'number' && Number.isFinite(fm.version)) meta.version = String(fm.version);

  const compatibility = optionalString(fm.compatibility);
  if (compatibility) meta.compatibility = compatibility;

  const rawTools = fm['allowed-tools'] ?? fm.allowedTools;
  if (typeof rawTools === 'string') {
    const tools = rawTools.split(/[\s,]+/).map((t) => t.trim()).filter(Boolean);
    if (tools.length > 0) meta.allowedTools = tools;
  } else if (Array.isArray(rawTools)) {
    const tools = rawTools.filter((t): t is string => typeof t === 'string').map((t) => t.trim()).filter(Boolean);
    if (tools.length > 0) meta.allowedTools = tools;
  }

  const rawMetadata = fm.metadata;
  if (rawMetadata && typeof rawMetadata === 'object' && !Array.isArray(rawMetadata)) {
    const record: Record<string, string> = {};
    for (const [key, value] of Object.entries(rawMetadata as Record<string, unknown>)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        record[key] = String(value);
      }
    }
    if (Object.keys(record).length > 0) meta.metadata = record;
  }

  return meta;
}

/** Find SKILL.md in a folder. Exact case first, then a case-insensitive match. */
export function findSkillMd(dir: string): string | null {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return null;
  }
  if (entries.includes('SKILL.md')) return 'SKILL.md';
  const alt = entries.find((n) => n.toLowerCase() === 'skill.md');
  return alt ?? null;
}

function isBinaryFile(absPath: string, size: number): boolean {
  if (size === 0) return false;
  let fd: number | null = null;
  try {
    fd = openSync(absPath, 'r');
    const buf = Buffer.alloc(Math.min(8192, size));
    const read = readSync(fd, buf, 0, buf.length, 0);
    for (let i = 0; i < read; i++) {
      if (buf[i] === 0) return true;
    }
    return false;
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        closeSync(fd);
      } catch {
        // ignore
      }
    }
  }
}

/** List every file under `dir` (skipping .git). Symlinks are listed, never followed. */
export function collectFiles(dir: string): SkillFile[] {
  const out: SkillFile[] = [];
  const walk = (absDir: string, relDir: string): void => {
    let entries: Dirent[];
    try {
      entries = readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === '.git') continue;
      const abs = join(absDir, entry.name);
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      let st;
      try {
        st = lstatSync(abs);
      } catch {
        continue;
      }
      if (st.isSymbolicLink()) {
        out.push({ path: rel, size: st.size, kind: 'symlink', executable: false });
        continue;
      }
      if (st.isDirectory()) {
        walk(abs, rel);
        continue;
      }
      if (!st.isFile()) {
        out.push({ path: rel, size: st.size, kind: 'other', executable: false });
        continue;
      }
      out.push({
        path: rel,
        size: st.size,
        kind: isBinaryFile(abs, st.size) ? 'binary' : 'text',
        executable: (st.mode & 0o111) !== 0,
      });
    }
  };
  walk(resolve(dir), '');
  out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return out;
}

/** Validate a skill folder and build the Skill object. */
export async function validateSkillDir(dir: string, context: SkillContext): Promise<Skill> {
  const absDir = resolve(dir);
  let dirStat;
  try {
    dirStat = lstatSync(absDir);
  } catch {
    throw new SkillFormatError(`Skill folder not found: ${absDir}`, 'Pass a folder that contains a SKILL.md file.');
  }
  if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) {
    throw new SkillFormatError(`Skill path is not a folder: ${absDir}`, 'Pass a folder that contains a SKILL.md file.');
  }
  const mdName = findSkillMd(absDir);
  if (!mdName) {
    throw new SkillFormatError(`No SKILL.md found in ${absDir}`, 'A skill folder must contain a SKILL.md file with name and description in its frontmatter.');
  }
  const mdPath = join(absDir, mdName);
  const mdStat = lstatSync(mdPath);
  if (mdStat.isSymbolicLink() || !mdStat.isFile()) {
    throw new SkillFormatError(`${mdName} must be a regular file, not a symbolic link.`, 'Replace the link with the real SKILL.md file.');
  }
  const skillMd = readFileSync(mdPath, 'utf8');
  const meta = parseSkillMeta(skillMd, mdName);
  const slug = slugify(meta.name);
  const id = context.source === 'github' && context.owner ? `${context.owner.toLowerCase()}/${slug}` : `local/${slug}`;
  const files = collectFiles(absDir);
  return {
    name: meta.name,
    slug,
    id,
    owner: context.owner,
    repo: context.repo,
    ref: context.ref,
    subpath: context.subpath,
    source: context.source,
    sourceUrl: context.sourceUrl,
    dir: absDir,
    meta,
    files,
    skillMd,
    fetchedAt: isoSeconds(),
  };
}

/** Load and validate a skill from a local folder. */
export async function loadLocalSkill(dirInput: string): Promise<Skill> {
  const raw = String(dirInput ?? '').trim();
  if (!raw) {
    throw new FetchError('No local folder given.', { hint: 'Pass a path to a folder that contains SKILL.md, for example ./my-skill.' });
  }
  const abs = resolve(expandHome(raw));
  let st;
  try {
    st = lstatSync(abs);
  } catch {
    throw new FetchError(`Local folder not found: ${dirInput}`, { hint: 'Pass a path to a folder that contains SKILL.md, for example ./my-skill.' });
  }
  if (st.isSymbolicLink() || !st.isDirectory()) {
    throw new FetchError(`Local path is not a folder: ${dirInput}`, { hint: 'Pass a path to a folder that contains SKILL.md, for example ./my-skill.' });
  }
  return validateSkillDir(abs, { owner: null, repo: null, ref: null, subpath: null, source: 'local', sourceUrl: null });
}
