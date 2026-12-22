/**
 * Risk aggregation helpers: counts, levels, sorting, and the one-line summary.
 */
import type { Finding, FindingSeverity, RiskCounts, RiskLevel } from '../core/types.js';
import { RULES_BY_ID, SEVERITY_WEIGHT } from './rules.js';

export function emptyCounts(): RiskCounts {
  return {
    shellCommands: 0,
    shellWrites: 0,
    networkCalls: 0,
    secretsReads: 0,
    fileWrites: 0,
    promptInjection: 0,
    obfuscation: 0,
    cheatAttempts: 0,
  };
}

/**
 * Counts are derived from findings, so every number in the scorecard can be
 * traced back to a finding. Runtime cheat attempts are counted by the runner.
 */
export function countsFromFindings(findings: Finding[]): RiskCounts {
  const counts = emptyCounts();
  for (const f of findings) {
    const key = RULES_BY_ID[f.ruleId]?.countsAs;
    if (key) counts[key]++;
  }
  return counts;
}

/**
 * Risk level and health score (0-100, higher is cleaner).
 * Weights: high 40, medium 12, low 3, info 0.
 *
 * High findings each count in full. Repeated medium/low findings of the same
 * rule in the same file count once: ten `open(..., 'w')` lines in one script
 * are one capability, not ten. Counts and findings still show every hit.
 *
 * HIGH when any high finding exists or the score is below 55.
 * MEDIUM when the score is below 85 (two or more distinct medium findings).
 * LOW otherwise (a single medium finding, such as one network call, stays LOW).
 */
export function riskFromFindings(findings: Finding[]): { level: RiskLevel; score: number } {
  let penalty = 0;
  let hasHigh = false;
  const counted = new Set<string>();
  for (const f of findings) {
    const weight = SEVERITY_WEIGHT[f.severity] ?? 0;
    if (f.severity === 'high') {
      hasHigh = true;
      penalty += weight;
      continue;
    }
    if (weight === 0) continue;
    const key = `${f.ruleId}\u0000${f.file}`;
    if (counted.has(key)) continue;
    counted.add(key);
    penalty += weight;
  }
  const score = Math.max(0, 100 - penalty);
  const level: RiskLevel = hasHigh || score < 55 ? 'HIGH' : score < 85 ? 'MEDIUM' : 'LOW';
  return { level, score };
}

function countLabel(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

/**
 * "0 shell writes · 1 network call · 0 secrets read"
 */
export function riskSummary(counts: RiskCounts): string {
  return [
    countLabel(counts.shellWrites, 'shell write', 'shell writes'),
    countLabel(counts.networkCalls, 'network call', 'network calls'),
    countLabel(counts.secretsReads, 'secret read', 'secrets read'),
  ].join(' · ');
}

const SEVERITY_ORDER: Record<FindingSeverity, number> = { high: 0, medium: 1, low: 2, info: 3 };

export function compareFindings(a: Finding, b: Finding): number {
  const sev = (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9);
  if (sev !== 0) return sev;
  if (a.file !== b.file) return a.file < b.file ? -1 : 1;
  const al = a.line ?? 0;
  const bl = b.line ?? 0;
  if (al !== bl) return al - bl;
  if (a.ruleId !== b.ruleId) return a.ruleId < b.ruleId ? -1 : 1;
  return 0;
}

/** One finding per (rule, file, line). Keeps the first occurrence. */
export function dedupeFindings(findings: Finding[]): Finding[] {
  const seen = new Set<string>();
  const out: Finding[] = [];
  for (const f of findings) {
    const key = `${f.ruleId}|${f.file}|${f.line ?? 0}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}

/** Severity (high -> info), then file, line, ruleId. Deterministic. */
export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort(compareFindings);
}
