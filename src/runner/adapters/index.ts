/**
 * Agent adapter registry. One interface, one adapter per agent.
 */
import type { AgentAdapter } from '../../core/types.js';
import { UsageError } from '../../core/errors.js';
import { claudeCode } from './claude-code.js';
import { codex } from './codex.js';
import { cursor } from './cursor.js';
import { opencode } from './opencode.js';
import { scripted } from './scripted.js';

/** All adapters, keyed by id. Order is the display order used by `skillproof adapters`. */
export const ADAPTERS: Record<string, AgentAdapter> = {
  'claude-code': claudeCode,
  codex,
  cursor,
  opencode,
  scripted,
};

/** Valid adapter ids in display order. */
export function adapterIds(): string[] {
  return Object.keys(ADAPTERS);
}

/** All adapters in display order. */
export function listAdapters(): AgentAdapter[] {
  return adapterIds().map((id) => ADAPTERS[id] as AgentAdapter);
}

/** Look up one adapter by id. Throws UsageError listing valid ids. */
export function getAdapter(name: string): AgentAdapter {
  const key = (name ?? '').trim().toLowerCase();
  const adapter = Object.prototype.hasOwnProperty.call(ADAPTERS, key) ? ADAPTERS[key] : undefined;
  if (!adapter) {
    throw new UsageError(`Unknown adapter "${name}".`, `Use one of: ${adapterIds().join(', ')}.`);
  }
  return adapter;
}

export { claudeCode, codex, cursor, opencode, scripted };
export { detectClaudeCode, parseClaudeCodeOutput, claudeCodeArgs } from './claude-code.js';
export { detectCodex, parseCodexOutput, codexArgs } from './codex.js';
export { detectCursor, parseCursorOutput, cursorArgs, findCursorBinary } from './cursor.js';
export { detectOpencode, parseOpencodeOutput, opencodeArgs } from './opencode.js';
export { skillBoostFromContent, solveProbability } from './scripted.js';
