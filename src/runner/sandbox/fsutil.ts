/**
 * Host-side file helpers shared by the local and Docker sandboxes.
 * All paths are resolved against the workspace and may never escape it.
 */
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const MAX_COPY_FILES = 2000;
const MAX_COPY_BYTES = 50 * 1024 * 1024;
const SKIPPED_DIRS = new Set(['.git', 'node_modules']);

/** Resolve `relPath` inside `baseDir`; throw when it would escape. */
export function resolveInside(baseDir: string, relPath: string, label = 'path'): string {
  const base = resolve(baseDir);
  const resolved = resolve(base, relPath === '' ? '.' : relPath);
  const rel = relative(base, resolved);
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error(`Refusing to access ${label} outside the sandbox workspace: ${relPath}`);
  }
  return resolved;
}

export function workspaceWriteFile(workdir: string, relPath: string, content: string | Buffer): void {
  const abs = resolveInside(workdir, relPath);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, content);
}

export function workspaceReadFile(workdir: string, relPath: string): string {
  return readFileSync(resolveInside(workdir, relPath), 'utf8');
}

export function workspaceExists(workdir: string, relPath: string): boolean {
  try {
    return existsSync(resolveInside(workdir, relPath));
  } catch {
    return false;
  }
}

/**
 * Copy a file or directory into the workspace. Symlinks are skipped (they
 * could point at host files); `.git` and `node_modules` are skipped too.
 */
export function workspaceCopyIn(workdir: string, srcAbsPath: string, destRelPath: string): void {
  const destAbs = resolveInside(workdir, destRelPath);
  let stat;
  try {
    stat = lstatSync(srcAbsPath);
  } catch {
    throw new Error(`Cannot copy ${srcAbsPath}: source does not exist.`);
  }
  if (stat.isSymbolicLink()) return;

  let files = 0;
  let bytes = 0;

  const copyFile = (from: string, to: string, size: number): void => {
    files += 1;
    bytes += size;
    if (files > MAX_COPY_FILES) throw new Error(`Refusing to copy more than ${MAX_COPY_FILES} files into the sandbox.`);
    if (bytes > MAX_COPY_BYTES) throw new Error('Refusing to copy more than 50 MB into the sandbox.');
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
  };

  const walk = (from: string, to: string): void => {
    const st = lstatSync(from);
    if (st.isSymbolicLink()) return;
    if (st.isDirectory()) {
      if (SKIPPED_DIRS.has(from.split(sep).pop() ?? '')) return;
      mkdirSync(to, { recursive: true });
      for (const name of readdirSync(from)) {
        if (SKIPPED_DIRS.has(name)) continue;
        walk(join(from, name), join(to, name));
      }
      return;
    }
    if (st.isFile()) copyFile(from, to, st.size);
  };

  if (stat.isDirectory()) {
    walk(srcAbsPath, destAbs);
  } else if (stat.isFile()) {
    copyFile(srcAbsPath, destAbs, stat.size);
  }
}

/** List files under `relDir` recursively. Returns forward-slash paths relative to `relDir`, sorted. Symlinked directories are not followed. */
export function workspaceListFiles(workdir: string, relDir = '.'): string[] {
  const startAbs = resolveInside(workdir, relDir);
  const out: string[] = [];
  const limit = 5000;

  const walk = (dir: string, prefix: string): void => {
    if (out.length >= limit) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (out.length >= limit) return;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '.git' || entry.name === 'node_modules') continue;
        walk(abs, rel);
      } else {
        out.push(rel);
      }
    }
  };

  walk(startAbs, '');
  out.sort();
  return out;
}
