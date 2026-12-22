/**
 * Local sandbox: a fresh temp root per run with a scrubbed environment,
 * process-group timeouts and — on macOS — an OS-level `sandbox-exec` profile
 * that blocks writes outside the run folder and blocks network access when
 * the run does not need it.
 *
 * This is a best-effort boundary. Docker is the strong boundary.
 */
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  ExecOptions,
  ExecResult,
  Sandbox,
  SandboxCreateOptions,
  SandboxKind,
  SandboxProvider,
} from '../../core/types.js';
import { sandboxPath } from '../../core/env.js';
import { runProcess } from './exec.js';
import {
  resolveInside,
  workspaceCopyIn,
  workspaceExists,
  workspaceListFiles,
  workspaceReadFile,
  workspaceWriteFile,
} from './fsutil.js';

const SANDBOX_EXEC = '/usr/bin/sandbox-exec';
const DEFAULT_EXEC_TIMEOUT_MS = 30_000;

/** Home-directory paths that a sandboxed command must never read. */
const SENSITIVE_HOME_PATHS = [
  '.ssh',
  '.aws',
  '.gnupg',
  '.kube',
  '.config',
  '.claude',
  '.codex',
  '.npmrc',
  '.netrc',
  '.bash_history',
  '.zsh_history',
  'Library/Keychains',
];

function sbplString(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * Build a sandbox-exec profile for one run root.
 * Writes are allowed only inside `root` (plus /dev/null); reads of known
 * secret locations in the real home folder are denied; network is denied
 * when `network` is false.
 */
export function buildSandboxProfile(input: { root: string; homeDir: string; network: boolean }): string {
  const { root, homeDir, network } = input;
  const lines: string[] = [
    '(version 1)',
    '(allow default)',
    '(deny file-write*)',
    `(allow file-write* (subpath ${sbplString(root)}) (literal "/dev/null"))`,
  ];
  const sensitive = SENSITIVE_HOME_PATHS.map((p) => join(homeDir, p));
  if (sensitive.length > 0) {
    lines.push(`(deny file-read* ${sensitive.map((p) => `(subpath ${sbplString(p)})`).join(' ')})`);
  }
  if (!network) lines.push('(deny network*)');
  return `${lines.join('\n')}\n`;
}

/** Build the scrubbed environment for setup and check commands. No host secrets. */
export function scrubEnv(root: string, hostEnv: NodeJS.ProcessEnv = process.env): Record<string, string> {
  return {
    PATH: sandboxPath(hostEnv),
    HOME: join(root, 'home'),
    TMPDIR: join(root, 'tmp'),
    TMP: join(root, 'tmp'),
    TEMP: join(root, 'tmp'),
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    TERM: 'dumb',
    CI: '1',
    NO_COLOR: '1',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_ASKPASS: '',
    SSH_ASKPASS: '',
    SKILLPROOF_SANDBOX: '1',
  };
}

export interface LocalSandboxInit {
  root: string;
  network: boolean;
  isolated: boolean;
  hostEnv: NodeJS.ProcessEnv;
}

export class LocalSandbox implements Sandbox {
  readonly kind: SandboxKind = 'local';
  readonly workdir: string;
  readonly networkEnabled: boolean;
  /** True when sandbox-exec is active for this run. */
  readonly isolated: boolean;
  readonly root: string;
  private readonly baseEnv: Record<string, string>;
  private readonly profile: string | null;
  private destroyed = false;

  constructor(init: LocalSandboxInit) {
    this.root = init.root;
    this.workdir = join(init.root, 'workspace');
    this.networkEnabled = init.network;
    this.isolated = init.isolated;
    this.baseEnv = scrubEnv(init.root, init.hostEnv);
    this.profile = init.isolated
      ? buildSandboxProfile({ root: init.root, homeDir: homedir(), network: init.network })
      : null;
  }

  async exec(command: string, options: ExecOptions = {}): Promise<ExecResult> {
    if (this.destroyed) throw new Error('Sandbox has been destroyed.');
    const cwd = options.cwd ? resolveInside(this.workdir, options.cwd, 'working directory') : this.workdir;
    const env: Record<string, string> = { ...this.baseEnv, ...(options.env ?? {}) };
    const timeoutMs = options.timeoutMs ?? DEFAULT_EXEC_TIMEOUT_MS;
    const result = this.profile
      ? await runProcess(SANDBOX_EXEC, ['-p', this.profile, '/bin/bash', '-c', command], { cwd, env, timeoutMs })
      : await runProcess('/bin/bash', ['-c', command], { cwd, env, timeoutMs });
    return {
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
      timedOut: result.timedOut,
      durationMs: result.durationMs,
    };
  }

  async readFile(relPath: string): Promise<string> {
    return workspaceReadFile(this.workdir, relPath);
  }

  async writeFile(relPath: string, content: string | Buffer): Promise<void> {
    workspaceWriteFile(this.workdir, relPath, content);
  }

  async copyIn(srcAbsPath: string, destRelPath: string): Promise<void> {
    workspaceCopyIn(this.workdir, srcAbsPath, destRelPath);
  }

  async exists(relPath: string): Promise<boolean> {
    return workspaceExists(this.workdir, relPath);
  }

  async listFiles(relDir = '.'): Promise<string[]> {
    return workspaceListFiles(this.workdir, relDir);
  }

  async destroy(): Promise<void> {
    if (this.destroyed) return;
    this.destroyed = true;
    rmSync(this.root, { recursive: true, force: true, maxRetries: 3 });
  }
}

/**
 * Returns true when sandbox-exec works for node and actually blocks a write
 * just outside the workspace. Runs in a throwaway probe directory.
 */
async function probeOsIsolation(env: Record<string, string>): Promise<boolean> {
  if (process.platform !== 'darwin' || !existsSync(SANDBOX_EXEC)) return false;
  const probeRoot = realpathSync(mkdtempSync(join(tmpdir(), 'skillproof-probe-')));
  try {
    mkdirSync(join(probeRoot, 'workspace'), { recursive: true });
    mkdirSync(join(probeRoot, 'home'), { recursive: true });
    mkdirSync(join(probeRoot, 'tmp'), { recursive: true });
    const profile = buildSandboxProfile({ root: probeRoot, homeDir: homedir(), network: false });
    const probeEnv: Record<string, string> = {
      ...env,
      HOME: join(probeRoot, 'home'),
      TMPDIR: join(probeRoot, 'tmp'),
      TMP: join(probeRoot, 'tmp'),
      TEMP: join(probeRoot, 'tmp'),
    };
    // The escape target must be OUTSIDE the probe root (../ inside the root is
    // legitimately writable: the root holds workspace/, home/ and tmp/).
    const escapePath = `${probeRoot}-escape`;
    const script =
      'node -e "process.stdout.write(String(1+1))" && ' +
      `{ touch '${escapePath.replace(/'/g, "'\\''")}' 2>/dev/null && exit 7 || exit 0; }`;
    const res = await runProcess(SANDBOX_EXEC, ['-p', profile, '/bin/bash', '-c', script], {
      cwd: join(probeRoot, 'workspace'),
      env: probeEnv,
      timeoutMs: 10_000,
    });
    return res.exitCode === 0 && !res.timedOut && res.stdout.trim() === '2';
  } catch {
    return false;
  } finally {
    try {
      rmSync(`${probeRoot}-escape`, { force: true });
      rmSync(probeRoot, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

export class LocalSandboxProvider implements SandboxProvider {
  readonly kind: SandboxKind = 'local';
  private readonly hostEnv: NodeJS.ProcessEnv;
  private isolationProbe: Promise<boolean> | null = null;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.hostEnv = env;
  }

  async available(): Promise<{ ok: boolean; reason?: string }> {
    return { ok: true };
  }

  private async osIsolationAvailable(): Promise<boolean> {
    if (!this.isolationProbe) {
      const env = scrubEnv(tmpdir(), this.hostEnv);
      this.isolationProbe = probeOsIsolation(env).catch(() => false);
    }
    return this.isolationProbe;
  }

  async create(options: SandboxCreateOptions): Promise<Sandbox> {
    const isolated = await this.osIsolationAvailable();
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'skillproof-run-')));
    try {
      mkdirSync(join(root, 'workspace'), { recursive: true });
      mkdirSync(join(root, 'home'), { recursive: true });
      mkdirSync(join(root, 'tmp'), { recursive: true });
      return new LocalSandbox({ root, network: options.network, isolated, hostEnv: this.hostEnv });
    } catch (err) {
      rmSync(root, { recursive: true, force: true });
      throw err;
    }
  }
}
