/**
 * Small terminal helpers shared by the CLI commands.
 */
import pc from 'picocolors';

export type Colors = ReturnType<typeof pc.createColors>;

/** Create a colorizer that is either active (ANSI codes) or a no-op. */
export function colorsFor(enabled: boolean): Colors {
  return pc.createColors(enabled);
}

/**
 * Decide whether colored output is on.
 * - `flag === false` (from --no-color) always wins.
 * - NO_COLOR (non-empty) disables color.
 * - FORCE_COLOR (non-empty, not "0") enables color.
 * - Otherwise color is on only when the stream is a TTY.
 */
export function colorEnabled(
  flag: boolean | undefined,
  env: NodeJS.ProcessEnv = process.env,
  stream: { isTTY?: boolean } | undefined = process.stdout,
): boolean {
  if (flag === false) return false;
  if (flag === true) return true;
  const no = env.NO_COLOR;
  if (typeof no === 'string' && no.length > 0) return false;
  const force = env.FORCE_COLOR;
  if (typeof force === 'string' && force.length > 0 && force !== '0') return true;
  return Boolean(stream?.isTTY);
}

/** Resolve the effective color flag from a command option and the global option. */
export function resolveColorFlag(local: boolean | undefined, global: boolean | undefined): boolean | undefined {
  if (local === false || global === false) return false;
  return undefined;
}

/** Horizontal rule used in pretty output. */
export function rule(width = 66): string {
  return '─'.repeat(width);
}

/** "512 B", "18.0 KB", "1.25 MB" */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** "1 file" / "6 files" */
export function countOf(n: number, singular: string, plural = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

export interface CliIo {
  stdout(text: string): void;
  stderr(text: string): void;
}

export interface Runtime {
  io: CliIo;
  env: NodeJS.ProcessEnv;
  /** Value of the top-level --no-color option (false when passed). */
  globalColor?: boolean;
}

export const defaultIo: CliIo = {
  stdout: (text) => {
    process.stdout.write(text);
  },
  stderr: (text) => {
    process.stderr.write(text);
  },
};
