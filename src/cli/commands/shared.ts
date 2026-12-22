/**
 * Helpers shared by CLI commands.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { EnvironmentError } from '../../core/errors.js';
import type { AdapterAvailability, AgentAdapter } from '../../core/types.js';

/** Create parent folders and write UTF-8 text. */
export async function writeTextFile(file: string, text: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text, 'utf8');
}

/** Turn an unavailable adapter into a clear, actionable error. */
export function adapterNotReady(adapter: AgentAdapter, availability: AdapterAvailability): EnvironmentError {
  const missing = availability.missing.length > 0 ? ` Missing: ${availability.missing.join(', ')}.` : '';
  const hints: string[] = [];
  if (availability.hint) hints.push(availability.hint.trim());
  hints.push('Try an offline demo with --adapter scripted (simulated, not a real measurement).');
  hints.push('Run `skillproof adapters` to see which agents work on this machine.');
  return new EnvironmentError(`Adapter "${adapter.name}" (${adapter.label}) is not ready.${missing}`, {
    hint: hints.join(' '),
  });
}
