/**
 * `skillproof scan <locator>` — offline static analysis. No adapter, no model calls.
 */
import { resolve } from 'node:path';
import { UsageError } from '../../core/errors.js';
import type { Finding, ScanResult, Skill } from '../../core/types.js';
import { fetchSkill } from '../../fetch/index.js';
import { wrapText } from '../../report/index.js';
import { scanSkill } from '../../scan/index.js';
import {
  colorEnabled,
  colorsFor,
  countOf,
  formatBytes,
  resolveColorFlag,
  rule,
  type Colors,
  type Runtime,
} from '../ui.js';
import { paintRiskLevel } from './check.js';
import { writeTextFile } from './shared.js';

export interface ScanRawOptions {
  json?: boolean;
  out?: string;
  ref?: string;
  path?: string;
  keep?: boolean;
  color?: boolean;
  verbose?: boolean;
}

export interface ScanOptions {
  locator: string;
  json: boolean;
  out: string | undefined;
  ref: string | undefined;
  path: string | undefined;
  keep: boolean;
  color: boolean;
  verbose: boolean;
}

export function parseScanOptions(locator: string, raw: ScanRawOptions, runtime: Runtime): ScanOptions {
  const loc = (locator ?? '').trim();
  if (!loc) {
    throw new UsageError('Missing skill locator.', 'Pass a GitHub skill (owner/repo) or a local folder (./my-skill). Example: skillproof scan ./my-skill');
  }
  const color = colorEnabled(resolveColorFlag(raw.color, runtime.globalColor), runtime.env, process.stdout);
  return {
    locator: loc,
    json: Boolean(raw.json),
    out: raw.out?.trim() ? raw.out.trim() : undefined,
    ref: raw.ref?.trim() ? raw.ref.trim() : undefined,
    path: raw.path?.trim() ? raw.path.trim() : undefined,
    keep: Boolean(raw.keep),
    color,
    verbose: Boolean(raw.verbose),
  };
}

function paintSeverity(c: Colors, severity: Finding['severity']): string {
  const label = severity.toUpperCase().padEnd(7);
  if (severity === 'high') return c.red(c.bold(label));
  if (severity === 'medium') return c.yellow(label);
  if (severity === 'low') return c.cyan(label);
  return c.dim(label);
}

/** Render the human-readable static scan report. */
export function formatScanReport(skill: Skill, scan: ScanResult, c: Colors, locator: string): string {
  const lines: string[] = [];
  const width = 68;
  lines.push('');
  lines.push(`  ${c.bold('SKILLPROOF SCAN')}   ${c.bold(skill.id)}`);
  const desc = (skill.meta.description || '').replace(/\s+/g, ' ').trim();
  if (desc) {
    for (const part of wrapText(desc, width - 4)) lines.push(`  ${c.dim(part)}`);
  }
  lines.push(`  ${c.dim(rule(width))}`);
  lines.push(
    `  ${c.bold('Risk')}      ${paintRiskLevel(c, scan.level)}  ${scan.score}/100   ${scan.summary}`,
  );
  lines.push(
    `  ${c.bold('Scan')}      ${countOf(scan.filesScanned, 'file')} · ${formatBytes(scan.bytesScanned)} · static only, nothing was executed`,
  );
  lines.push(`  ${c.dim(rule(width))}`);

  if (scan.findings.length === 0) {
    lines.push('');
    lines.push(`  ${c.green('No findings.')} The scanner read ${countOf(scan.filesScanned, 'file')} (${formatBytes(scan.bytesScanned)}) and found no risky patterns.`);
    lines.push('');
  } else {
    for (const finding of scan.findings) {
      lines.push('');
      const location = finding.line !== null ? `${finding.file}:${finding.line}` : finding.file;
      lines.push(`  ${paintSeverity(c, finding.severity)}  ${c.bold(finding.ruleId.padEnd(9))} ${location}`);
      const body = `${c.bold(finding.title)} — ${finding.message}`;
      for (const part of wrapText(body, width - 11)) lines.push(`           ${part}`);
      if (finding.evidence) {
        for (const part of wrapText(`| ${finding.evidence}`, width - 13)) lines.push(`           ${c.dim(part)}`);
      }
    }
    lines.push('');
  }

  lines.push(`  ${c.dim(rule(width))}`);
  lines.push(
    `  ${c.dim('Static scan only.')} Run ${c.bold(`npx @tanay-bot/skillproof check ${locator}`)} for an A/B test against real tasks.`,
  );
  lines.push('');
  return lines.join('\n');
}

/** One-line summary for CI logs; goes to stderr so stdout stays valid JSON. */
export function formatScanJsonSummary(skillId: string, scan: ScanResult): string {
  const findings = `${scan.findings.length} ${scan.findings.length === 1 ? 'finding' : 'findings'}`;
  return `scan ${skillId}: ${scan.level} risk (score ${scan.score}), ${findings}`;
}

export async function executeScan(locator: string, raw: ScanRawOptions, runtime: Runtime): Promise<void> {
  const opts = parseScanOptions(locator, raw, runtime);
  const c = colorsFor(opts.color);
  const out = runtime.io.stdout;
  const err = runtime.io.stderr;
  const stderrTTY = Boolean((process.stderr as { isTTY?: boolean }).isTTY);
  const showProgress = opts.verbose || (!opts.json && stderrTTY);
  const progress = (line: string): void => {
    if (showProgress) err(`${c.dim('→')} ${line}\n`);
  };

  progress(`Fetching ${opts.locator}…`);
  const fetched = await fetchSkill(opts.locator, { ref: opts.ref, path: opts.path, keep: opts.keep });
  try {
    progress(`Scanning ${fetched.skill.files.length} file${fetched.skill.files.length === 1 ? '' : 's'} (read-only, offline)…`);
    const scan = scanSkill(fetched.skill);

    if (opts.json) {
      out(`${JSON.stringify(scan, null, 2)}\n`);
      err(`${formatScanJsonSummary(fetched.skill.id, scan)}\n`);
    } else {
      out(formatScanReport(fetched.skill, scan, c, opts.locator));
    }

    if (opts.out) {
      const file = resolve(opts.out);
      await writeTextFile(file, `${JSON.stringify(scan, null, 2)}\n`);
      err(`${c.dim('Wrote')} ${file}\n`);
    }
  } finally {
    await fetched.cleanup();
  }
}
