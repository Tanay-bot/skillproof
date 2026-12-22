/**
 * Public API of the static scanner.
 */
export { scanSkill, scanText, looksLikeShellCommand } from './scan.js';
export type { ScanOptions, ScanTextOptions } from './scan.js';
export { riskFromFindings, riskSummary, emptyCounts, countsFromFindings, sortFindings, dedupeFindings } from './summary.js';
export { RULES, RULES_BY_ID, SEVERITY_WEIGHT } from './rules.js';
export type { RuleMeta } from './rules.js';
export { redactEvidence, findInvisible, stripInvisible } from './redact.js';
export type { InvisibleHit } from './redact.js';

import type { FindingCategory, FindingSeverity } from '../core/types.js';
import { RULES } from './rules.js';

export interface ScanRuleInfo {
  ruleId: string;
  category: FindingCategory;
  severity: FindingSeverity;
  title: string;
  message: string;
}

/** Rule catalog for docs and `skillproof scan --help`. */
export function scanRules(): ScanRuleInfo[] {
  return RULES.map((r) => ({
    ruleId: r.ruleId,
    category: r.category,
    severity: r.severity,
    title: r.title,
    message: r.message,
  }));
}
