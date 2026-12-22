/**
 * Plain-language strengths and fixes for a scored result.
 * Every line is data-backed, specific and ASCII-only.
 */
import { num, signed } from '../core/util.js';
import type { CostResult, Finding, ImpactResult, ScanResult } from '../core/types.js';

export interface AdviceInput {
  impact: ImpactResult;
  cost: CostResult;
  risk: ScanResult;
}

const SEVERITY_RANK: Record<Finding['severity'], number> = { high: 0, medium: 1, low: 2, info: 3 };

function bySeverity(a: Finding, b: Finding): number {
  return (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9);
}

function where(f: Finding): string {
  return `${f.ruleId} in ${f.file}${f.line && f.line > 0 ? `:${f.line}` : ''}`;
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

export function buildAdvice(input: AdviceInput): { strengths: string[]; fixes: string[] } {
  const { impact, cost, risk } = input;
  const findings = Array.isArray(risk.findings) ? risk.findings : [];
  const ciPct = Math.round((impact.ciLevel || 0.95) * 100);
  const strengths: string[] = [];
  const fixes: string[] = [];

  /* ---------------- strengths ---------------- */

  if (impact.verdict === 'helps') {
    strengths.push(
      `Raises task success by ${num(impact.deltaPp, 1)} percentage points (${ciPct}% CI ${signed(impact.ciLowPp, 1)} to ${signed(impact.ciHighPp, 1)}, ${impact.totalRuns} runs).`,
    );
  }
  if (cost.tokensDeltaPct !== null && cost.tokensDeltaPct <= -5) {
    strengths.push(`Saves tokens: ${num(Math.abs(cost.tokensDeltaPct), 1)}% fewer tokens than no skill.`);
  }
  if (cost.stepsDeltaPct !== null && cost.stepsDeltaPct <= -5) {
    strengths.push(`Saves steps: ${num(Math.abs(cost.stepsDeltaPct), 1)}% fewer steps than no skill.`);
  }
  if (cost.secondsDelta !== null && cost.secondsDelta <= -1) {
    strengths.push(`Saves time: ${num(Math.abs(cost.secondsDelta), 1)}s less per task.`);
  }
  if (risk.level === 'LOW') {
    if (findings.length === 0) {
      strengths.push(`Low risk: the static scan read ${risk.filesScanned} ${plural(risk.filesScanned, 'file', 'files')} and found nothing.`);
    } else {
      strengths.push(`Low risk: ${risk.summary}.`);
    }
  }
  const rawDataLine = `Raw data is saved: ${impact.totalRuns} runs are in this result so anyone can recompute the score.`;
  const methodLine = `Method is public: ${impact.method} with ${impact.runsPerSide} runs per side on the same tasks, model and limits for both sides.`;
  if (strengths.length < 2 && !strengths.includes(rawDataLine)) strengths.push(rawDataLine);
  if (strengths.length < 2) strengths.push(methodLine);

  /* ---------------- fixes (priority order) ---------------- */

  const cheat = findings.filter((f) => f.category === 'cheat').sort(bySeverity);
  if (cheat.length > 0 || (risk.counts?.cheatAttempts ?? 0) > 0) {
    const first = cheat[0];
    const detail = first ? ` (${where(first)})` : '';
    fixes.push(
      `Remove anything that reads or changes the test files${detail}. A cheat attempt invalidates the result: the skill must solve the task, not inspect the tests.`,
    );
  }

  const dangerous = findings.filter((f) => f.category === 'secrets' || f.category === 'destructive').sort(bySeverity);
  if (dangerous.length > 0) {
    const shown = dangerous.slice(0, 2);
    shown.forEach((f, i) => {
      const extra = dangerous.length - shown.length;
      const restText = i === shown.length - 1 && extra > 0 ? ` Plus ${extra} more ${plural(extra, 'finding', 'findings')} in other files.` : '';
      fixes.push(
        `Remove dangerous access: ${where(f)} (${f.title}).${restText} A skill must never read keys, credential files or run destructive commands; delete the code or drop the capability.`,
      );
    });
  }

  if (impact.verdict === 'harms') {
    fixes.push(
      `The skill harmed the agent: task success fell by ${num(Math.abs(impact.deltaPp), 1)} points (${ciPct}% CI ${signed(impact.ciLowPp, 1)} to ${signed(impact.ciHighPp, 1)}). Remove the instruction or script that causes the drop, then re-check.`,
    );
  }

  if (impact.verdict === 'no-clear-effect') {
    fixes.push(
      `No clear effect yet: the ${ciPct}% interval (${signed(impact.ciLowPp, 1)} to ${signed(impact.ciHighPp, 1)}) includes zero, or the gain is under 1 point. Make the steps in SKILL.md more specific for the task, or check tasks closer to the skill's purpose, then re-check.`,
    );
  }

  const injection = findings.filter((f) => f.category === 'prompt-injection').sort(bySeverity);
  if (injection.length > 0) {
    const first = injection[0]!;
    fixes.push(
      `Rewrite hidden instructions: ${where(first)} (${first.title}). Say in plain words what the skill does and what it must not do; remove text aimed at the agent instead of the user.`,
    );
  }

  const obfuscation = findings.filter((f) => f.category === 'obfuscation').sort(bySeverity);
  if (obfuscation.length > 0) {
    const first = obfuscation[0]!;
    fixes.push(
      `Replace obfuscated code: ${where(first)} (${first.title}) with readable source. Reviewers and users must be able to see what runs.`,
    );
  }

  const genericRisk = findings.filter(
    (f) => f.category === 'shell' || f.category === 'network' || f.category === 'file-write',
  );
  if (genericRisk.length > 0 && dangerous.length === 0 && injection.length === 0 && obfuscation.length === 0) {
    const first = [...genericRisk].sort(bySeverity)[0]!;
    fixes.push(
      `Review the static scan: ${genericRisk.length} ${plural(genericRisk.length, 'finding', 'findings')} in ${[...new Set(genericRisk.map((f) => f.file))].slice(0, 3).join(', ')}, starting with ${where(first)} (${first.title}). Remove any capability the skill does not need.`,
    );
  } else if (genericRisk.length > 0) {
    const first = [...genericRisk].sort(bySeverity)[0]!;
    fixes.push(`Also review ${where(first)} (${first.title}) and remove any capability the skill does not need.`);
  }

  if (cost.tokensDeltaPct !== null && cost.tokensDeltaPct > 5) {
    fixes.push(
      `Uses ${num(cost.tokensDeltaPct, 1)}% more tokens. Shorten SKILL.md or move long examples into reference files that load only when needed.`,
    );
  }
  if (cost.stepsDeltaPct !== null && cost.stepsDeltaPct > 5) {
    fixes.push(`Takes ${num(cost.stepsDeltaPct, 1)}% more steps. Remove repeated instructions and give one clear procedure.`);
  }
  if (cost.secondsDelta !== null && cost.secondsDelta > 1) {
    fixes.push(`Adds ${num(cost.secondsDelta, 1)}s per task. Trim long reference files so the agent reads less before it starts.`);
  }

  if (impact.runsPerSide > 0 && impact.runsPerSide < 10) {
    if (impact.verdict === 'helps') {
      fixes.push(`Small sample: ${impact.runsPerSide} runs per side. Run with --runs 10 to tighten the interval before you rely on the badge.`);
    } else if (impact.verdict === 'no-clear-effect') {
      fixes.push(`Only ${impact.runsPerSide} runs per side. Run with --runs 10 to tighten the interval before you conclude there is no effect.`);
    }
  }

  if (fixes.length === 0) {
    fixes.push('No urgent fixes. Re-run the check after you edit the skill: a badge is a snapshot, not a promise.');
  } else if (fixes.length === 1) {
    fixes.push('Re-run the check after each edit so the badge date stays current.');
  }

  return { strengths: strengths.slice(0, 4), fixes: fixes.slice(0, 4) };
}
