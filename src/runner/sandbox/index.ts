/**
 * Sandbox selection and provider factory.
 */
import { EnvironmentError } from '../../core/errors.js';
import type { SandboxKind, SandboxProvider } from '../../core/types.js';
import { DockerSandboxProvider, DEFAULT_DOCKER_IMAGE } from './docker.js';
import { LocalSandboxProvider } from './local.js';

export { LocalSandbox, LocalSandboxProvider, buildSandboxProfile, scrubEnv } from './local.js';
export type { LocalSandboxInit } from './local.js';
export { DockerSandbox, DockerSandboxProvider, DEFAULT_DOCKER_IMAGE } from './docker.js';
export { runProcess, shellQuote } from './exec.js';

/**
 * Pick the sandbox implementation.
 * - `local`: always the local sandbox.
 * - `docker`: Docker if the daemon answers, else EnvironmentError with a hint.
 * - `auto`: Docker when available, otherwise local.
 */
export async function selectSandboxKind(
  preferred: SandboxKind | 'auto',
  _env: NodeJS.ProcessEnv = process.env,
): Promise<SandboxKind> {
  if (preferred === 'local') return 'local';
  const docker = new DockerSandboxProvider();
  const availability = await docker.available();
  if (preferred === 'docker') {
    if (availability.ok) return 'docker';
    throw new EnvironmentError(
      `Docker sandbox requested, but the Docker daemon is not reachable${availability.reason ? `: ${availability.reason}` : '.'}`,
      {
        hint: 'Start Docker Desktop or the Docker daemon, then retry. Or pass --sandbox local to use the best-effort local sandbox.',
      },
    );
  }
  return availability.ok ? 'docker' : 'local';
}

export function createSandboxProvider(kind: SandboxKind, options?: { image?: string }): SandboxProvider {
  if (kind === 'docker') return new DockerSandboxProvider(options?.image || DEFAULT_DOCKER_IMAGE);
  return new LocalSandboxProvider();
}
