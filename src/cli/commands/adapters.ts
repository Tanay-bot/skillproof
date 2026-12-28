/**
 * `skillproof adapters` — show which agent adapters can run on this machine.
 */
import type { AdapterAvailability, AgentAdapter } from '../../core/types.js';
import { wrapText } from '../../report/index.js';
import { listAdapters } from '../../runner/index.js';
import { colorEnabled, colorsFor, resolveColorFlag, rule, type Runtime } from '../ui.js';

export interface AdaptersRawOptions {
  color?: boolean;
}

interface Row {
  adapter: AgentAdapter;
  availability: AdapterAvailability;
}

function statusOf(row: Row): 'ready' | 'not installed' | 'missing env' {
  if (row.availability.available) return 'ready';
  if (!row.availability.installed) return 'not installed';
  return 'missing env';
}

function detailOf(row: Row): string {
  const { adapter, availability } = row;
  if (availability.available) {
    if (adapter.simulated) return 'Offline simulator for demos and tests. Not a measurement of your skill.';
    const model = adapter.defaultModel === 'default' ? 'CLI default model' : adapter.defaultModel;
    const version = availability.version ? ` ${availability.version}` : '';
    return `Binary${version} found. ${model}. Installs skills at ${adapter.skillDir}/.`;
  }
  const parts: string[] = [];
  if (availability.missing.length > 0) parts.push(`Missing: ${availability.missing.join(', ')}.`);
  if (availability.hint) parts.push(availability.hint.trim());
  return parts.join(' ') || 'Not available.';
}

export async function executeAdapters(raw: AdaptersRawOptions, runtime: Runtime): Promise<void> {
  const color = colorEnabled(resolveColorFlag(raw.color, runtime.globalColor), runtime.env, process.stdout);
  const c = colorsFor(color);
  const out = runtime.io.stdout;

  const rows: Row[] = await Promise.all(
    listAdapters().map(async (adapter) => ({ adapter, availability: await adapter.detect() })),
  );

  const idWidth = Math.max(11, ...rows.map((r) => r.adapter.name.length));
  const statusWidth = 13;
  const detailWidth = 58;
  const width = 2 + idWidth + 2 + statusWidth + 1 + detailWidth;

  const lines: string[] = [];
  lines.push('');
  lines.push(`  ${c.bold('SKILLPROOF ADAPTERS')}`);
  lines.push(`  ${c.dim(rule(width))}`);
  lines.push(`  ${c.dim('ADAPTER'.padEnd(idWidth))}  ${c.dim('STATUS'.padEnd(statusWidth))} ${c.dim('DETAIL')}`);

  for (const row of rows) {
    const status = statusOf(row);
    const painted =
      status === 'ready' ? c.green(status) : status === 'missing env' ? c.yellow(status) : c.red(status);
    const detailLines = wrapText(detailOf(row), detailWidth);
    const id = row.adapter.name.padEnd(idWidth);
    lines.push(`  ${c.bold(id)}  ${painted.padEnd(statusWidth)} ${detailLines[0] ?? ''}`);
    for (const extra of detailLines.slice(1)) {
      lines.push(`  ${' '.repeat(idWidth)}  ${' '.repeat(statusWidth)} ${extra}`);
    }
  }

  lines.push(`  ${c.dim(rule(width))}`);
  lines.push(`  ${c.dim('Run')} ${c.bold('npx @tanay-bot/skillproof check <locator> --adapter <id>')} ${c.dim('to use one.')}`);
  lines.push(`  ${c.dim('Real adapters need the agent CLI and its API key. The simulator needs nothing.')}`);
  lines.push('');
  out(`${lines.join('\n')}\n`);
}
