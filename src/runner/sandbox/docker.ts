/**
 * Docker sandbox: one throwaway container per run, with the run folder
 * mounted at /sandbox (workspace, home and tmp) and `--network none` when the
 * run does not need the network.
 */
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EnvironmentError } from '../../core/errors.js';
import type {
  ExecOptions,
  ExecResult,
  Sandbox,
  SandboxCreateOptions,
  SandboxKind,
  SandboxProvider,
} from '../../core/types.js';
import { runProcess } from './exec.js';
import {
  resolveInside,
  workspaceCopyIn,
  workspaceExists,
  workspaceListFiles,
  workspaceReadFile,
  workspaceWriteFile,
} from './fsutil.js';

export const DEFAULT_DOCKER_IMAGE = 'node:22-bookworm';
const DEFAULT_EXEC_TIMEOUT_MS = 30_000;
const CONTAINER_ROOT = '/sandbox';
const CONTAINER_WORKDIR = `${CONTAINER_ROOT}/workspace`;

function firstLine(text: string): string {
  return (
    text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0) ?? ''
  );
}

export class DockerSandbox implements Sandbox {
  readonly kind: SandboxKind = 'docker';
  readonly workdir: string;
  readonly networkEnabled: boolean;
  private readonly root: string;
  private readonly container: string;
  private destroyed = false;

  constructor(root: string, container: string, network: boolean) {
    this.root = root;
    this.container = container;
    this.workdir = join(root, 'workspace');
    this.networkEnabled = network;
  }

  async exec(command: string, options: ExecOptions = {}): Promise<ExecResult> {
    if (this.destroyed) throw new Error('Sandbox has been destroyed.');
    const relCwd = options.cwd ?? '.';
    resolveInside(this.workdir, relCwd, 'working directory');
    const cleanCwd = relCwd.replace(/^\.\/?/, '');
    const containerCwd = cleanCwd && cleanCwd !== '.' ? `${CONTAINER_WORKDIR}/${cleanCwd}` : CONTAINER_WORKDIR;

    const args: string[] = [
      'exec',
      '-w',
      containerCwd,
      '-e',
      `HOME=${CONTAINER_ROOT}/home`,
      '-e',
      `TMPDIR=${CONTAINER_ROOT}/tmp`,
      '-e',
      `TMP=${CONTAINER_ROOT}/tmp`,
      '-e',
      'TEMP=/sandbox/tmp',
      '-e',
      'LANG=C.UTF-8',
      '-e',
      'LC_ALL=C.UTF-8',
      '-e',
      'TERM=dumb',
      '-e',
      'CI=1',
      '-e',
      'NO_COLOR=1',
      '-e',
      'GIT_CONFIG_NOSYSTEM=1',
      '-e',
      'GIT_TERMINAL_PROMPT=0',
      '-e',
      'SKILLPROOF_SANDBOX=1',
    ];
    for (const [key, value] of Object.entries(options.env ?? {})) {
      if (value.length > 0) args.push('-e', `${key}=${value}`);
    }
    args.push(this.container, '/bin/bash', '-c', command);

    const timeoutMs = options.timeoutMs ?? DEFAULT_EXEC_TIMEOUT_MS;
    const result = await runProcess('docker', args, {
      cwd: this.workdir,
      env: process.env,
      timeoutMs,
    });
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
    try {
      await runProcess('docker', ['rm', '-f', this.container], {
        cwd: tmpdir(),
        env: process.env,
        timeoutMs: 20_000,
      });
    } catch {
      /* container may already be gone */
    }
    rmSync(this.root, { recursive: true, force: true, maxRetries: 3 });
  }
}

export class DockerSandboxProvider implements SandboxProvider {
  readonly kind: SandboxKind = 'docker';
  private readonly image: string;

  constructor(image: string = DEFAULT_DOCKER_IMAGE) {
    this.image = image;
  }

  async available(): Promise<{ ok: boolean; reason?: string }> {
    const res = await runProcess('docker', ['info', '--format', '{{.ServerVersion}}'], {
      cwd: tmpdir(),
      env: process.env,
      timeoutMs: 4000,
    });
    if (res.exitCode === 0 && !res.timedOut) return { ok: true };
    const reason = res.timedOut
      ? 'Docker did not respond within 4 seconds.'
      : firstLine(res.stderr) || 'Docker daemon is not reachable.';
    return { ok: false, reason };
  }

  async create(options: SandboxCreateOptions): Promise<Sandbox> {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'skillproof-dock-')));
    const name = `sp-${randomBytes(6).toString('hex')}`;
    const image = options.image || this.image;
    try {
      mkdirSync(join(root, 'workspace'), { recursive: true });
      mkdirSync(join(root, 'home'), { recursive: true });
      mkdirSync(join(root, 'tmp'), { recursive: true });

      const args: string[] = [
        'run',
        '-d',
        '--name',
        name,
        '--workdir',
        CONTAINER_WORKDIR,
        '-v',
        `${root}:${CONTAINER_ROOT}`,
      ];
      if (!options.network) args.push('--network', 'none');
      args.push(image, 'sleep', 'infinity');

      const res = await runProcess('docker', args, {
        cwd: root,
        env: process.env,
        timeoutMs: 180_000,
      });
      if (res.exitCode !== 0 || res.timedOut) {
        const detail = firstLine(res.stderr) || (res.timedOut ? 'docker run timed out' : 'docker run failed');
        throw new EnvironmentError(`Could not start the Docker sandbox: ${detail}`, {
          hint: 'Check that the Docker daemon is running and that the image can be pulled. Or pass --sandbox local.',
        });
      }
      return new DockerSandbox(root, name, options.network);
    } catch (err) {
      try {
        await runProcess('docker', ['rm', '-f', name], { cwd: tmpdir(), env: process.env, timeoutMs: 15_000 });
      } catch {
        /* ignore */
      }
      rmSync(root, { recursive: true, force: true });
      throw err;
    }
  }
}
