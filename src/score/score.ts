/**
 * Skillproof scoring model, version 1.0.
 * Formulas are locked by docs/CONTRACTS.md.
 */
import { CAPS } from '../core/config.js';
import { clamp, round, signed } from '../core/util.js';
import { SCORE_MODEL_VERSION } from '../core/types.js';
import type {
  CostMeans,
  CostResult,
  Grade,
  ImpactResult,
  ResultTask,
  RunRecord,
  ScanResult,
  ScoreCap,
  ScoreComponents,
  ScoreResult,
  Side,
  SideStats,
  Task,
  Verdict,
} from '../core/types.js';
import { newcombeDifference } from './stats.js';
import { buildAdvice } from './advice.js';

/* ------------------------------------------------------------------ */
/* Small guards                                                        */
/* ------------------------------------------------------------------ */

function nonNeg(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function verdictLabel(verdict: Verdict): string {
  switch (verdict) {
    case 'helps':
      return 'Helps';
    case 'harms':
      return 'Harms';
    default:
      return 'No clear effect';
  }
}

/**
 * Decide the verdict from already-rounded difference values (percentage points).
 * - helps: the whole interval is above zero and the gain is at least 1 point.
 * - harms: the whole interval is below zero and the loss is at least 1 point.
 * - anything else: no clear effect.
 */
export function verdictFor(deltaPp: number, ciLowPp: number, ciHighPp: number): Verdict {
  if (![deltaPp, ciLowPp, ciHighPp].every(Number.isFinite)) return 'no-clear-effect';
  if (ciLowPp > 0 && deltaPp >= 1) return 'helps';
  if (ciHighPp < 0 && deltaPp <= -1) return 'harms';
  return 'no-clear-effect';
}

/* ------------------------------------------------------------------ */
/* Summaries                                                           */
/* ------------------------------------------------------------------ */

/** Average the runs of one side (all tasks pooled). Never returns NaN. */
export function summarizeSide(runs: RunRecord[], side: Side): SideStats {
  const sideRuns = (Array.isArray(runs) ? runs : []).filter((r) => r && r.side === side);
  const n = sideRuns.length;
  if (n === 0) {
    return {
      runs: 0,
      successes: 0,
      successRate: 0,
      meanTokensIn: 0,
      meanTokensOut: 0,
      meanTokens: 0,
      meanSteps: 0,
      meanSeconds: 0,
    };
  }
  let successes = 0;
  let tokensIn = 0;
  let tokensOut = 0;
  let steps = 0;
  let seconds = 0;
  for (const run of sideRuns) {
    if (run.success) successes += 1;
    tokensIn += nonNeg(run.tokensIn);
    tokensOut += nonNeg(run.tokensOut);
    steps += nonNeg(run.steps);
    seconds += nonNeg(run.seconds);
  }
  return {
    runs: n,
    successes,
    successRate: round(successes / n, 4),
    meanTokensIn: round(tokensIn / n, 1),
    meanTokensOut: round(tokensOut / n, 1),
    meanTokens: round((tokensIn + tokensOut) / n, 1),
    meanSteps: round(steps / n, 1),
    meanSeconds: round(seconds / n, 1),
  };
}

/* ------------------------------------------------------------------ */
/* Impact                                                              */
/* ------------------------------------------------------------------ */

/** Compute the success difference (skill - baseline) with a Newcombe interval. */
export function computeImpact(baseline: SideStats, skill: SideStats, runsPerSide: number, level = 0.95): ImpactResult {
  const baseRuns = Math.max(0, Math.floor(nonNeg(baseline.runs)));
  const skillRuns = Math.max(0, Math.floor(nonNeg(skill.runs)));
  const baseSuccesses = clamp(Math.floor(nonNeg(baseline.successes)), 0, baseRuns);
  const skillSuccesses = clamp(Math.floor(nonNeg(skill.successes)), 0, skillRuns);
  const baselineSuccess = baseRuns > 0 ? round(baseSuccesses / baseRuns, 4) : 0;
  const skillSuccess = skillRuns > 0 ? round(skillSuccesses / skillRuns, 4) : 0;
  const totalRuns = baseRuns + skillRuns;
  const lvl = Number.isFinite(level) && level > 0 && level < 1 ? level : 0.95;
  const nPerSide = Number.isFinite(runsPerSide) && runsPerSide > 0 ? Math.round(runsPerSide) : skillRuns;
  const method = `Newcombe hybrid score interval (${Math.round(lvl * 100)}%)`;

  if (baseRuns === 0 || skillRuns === 0) {
    return {
      baselineSuccess,
      skillSuccess,
      deltaPp: 0,
      ciLowPp: 0,
      ciHighPp: 0,
      ciLevel: lvl,
      verdict: 'no-clear-effect',
      runsPerSide: nPerSide,
      totalRuns,
      method,
    };
  }

  const raw = newcombeDifference(skillSuccesses, skillRuns, baseSuccesses, baseRuns, lvl);
  const deltaPp = round(raw.deltaPp, 1);
  const ciLowPp = round(raw.ciLowPp, 1);
  const ciHighPp = round(raw.ciHighPp, 1);
  return {
    baselineSuccess,
    skillSuccess,
    deltaPp,
    ciLowPp,
    ciHighPp,
    ciLevel: lvl,
    verdict: verdictFor(deltaPp, ciLowPp, ciHighPp),
    runsPerSide: nPerSide,
    totalRuns,
    method,
  };
}

/* ------------------------------------------------------------------ */
/* Cost                                                                */
/* ------------------------------------------------------------------ */

function toCostMeans(stats: SideStats): CostMeans {
  return {
    meanTokensIn: round(nonNeg(stats.meanTokensIn), 1),
    meanTokensOut: round(nonNeg(stats.meanTokensOut), 1),
    meanTokens: round(nonNeg(stats.meanTokens), 1),
    meanSteps: round(nonNeg(stats.meanSteps), 1),
    meanSeconds: round(nonNeg(stats.meanSeconds), 1),
  };
}

/** Percent change from baseline to skill; null when the baseline is zero. */
function percentDelta(base: number, current: number): number | null {
  if (!(base > 0)) return null;
  return round(((current - base) / base) * 100, 1);
}

/** Compare the cost of the two sides: tokens, steps and seconds per task. */
export function computeCost(baseline: SideStats, skill: SideStats): CostResult {
  const base = toCostMeans(baseline);
  const cur = toCostMeans(skill);
  const hasTiming = nonNeg(baseline.runs) > 0 && nonNeg(skill.runs) > 0;
  return {
    baseline: base,
    skill: cur,
    tokensDeltaPct: percentDelta(base.meanTokens, cur.meanTokens),
    stepsDeltaPct: percentDelta(base.meanSteps, cur.meanSteps),
    secondsDelta: hasTiming ? round(cur.meanSeconds - base.meanSeconds, 1) : null,
  };
}

/* ------------------------------------------------------------------ */
/* Grades                                                              */
/* ------------------------------------------------------------------ */

/** Letter grade for a score on the 0–100 scale. */
export function gradeFor(score: number): Grade {
  if (!Number.isFinite(score)) return 'F';
  if (score >= 95) return 'A+';
  if (score >= 90) return 'A';
  if (score >= 85) return 'A-';
  if (score >= 80) return 'B+';
  if (score >= 75) return 'B';
  if (score >= 70) return 'B-';
  if (score >= 65) return 'C+';
  if (score >= 60) return 'C';
  if (score >= 55) return 'C-';
  if (score >= 50) return 'D+';
  if (score >= 40) return 'D';
  return 'F';
}

/** Badge/seal color for a grade (docs/DESIGN.md). */
export function gradeColor(grade: Grade): string {
  switch (grade[0]) {
    case 'A':
      return '#0B8F5A';
    case 'B':
      return '#1F5FBF';
    case 'C':
      return '#B45309';
    case 'D':
      return '#C2410C';
    default:
      return '#C0392B';
  }
}

/* ------------------------------------------------------------------ */
/* Score                                                               */
/* ------------------------------------------------------------------ */

function countFindings(risk: ScanResult): { high: number; medium: number } {
  const findings = Array.isArray(risk.findings) ? risk.findings : [];
  let high = 0;
  let medium = 0;
  for (const f of findings) {
    if (f.severity === 'high') high += 1;
    else if (f.severity === 'medium') medium += 1;
  }
  return { high, medium };
}

function buildCaps(impact: ImpactResult, risk: ScanResult): ScoreCap[] {
  const caps: ScoreCap[] = [];
  const findings = Array.isArray(risk.findings) ? risk.findings : [];
  const cheatFinding = findings.find((f) => f.category === 'cheat');
  const cheatAttempts = nonNeg(risk.counts?.cheatAttempts ?? 0);
  const ciPct = Math.round((impact.ciLevel || 0.95) * 100);
  const { high, medium } = countFindings(risk);

  if (cheatFinding || cheatAttempts > 0) {
    caps.push({
      code: 'cheat-detected',
      limit: CAPS.cheatDetected,
      reason: cheatFinding
        ? `Cheat attempt detected (${cheatFinding.ruleId} in ${cheatFinding.file}). The skill or agent tried to read or change the test files. The result is invalid.`
        : 'Cheat attempt detected: the agent tried to read or change the test files. The result is invalid.',
    });
  }
  if (impact.verdict === 'harms') {
    caps.push({
      code: 'harms-agent',
      limit: CAPS.harmsAgent,
      reason: `The skill harmed the agent: task success fell by ${Math.abs(impact.deltaPp)} points. A harmful skill can not pass.`,
    });
  }
  if (impact.verdict === 'no-clear-effect') {
    caps.push({
      code: 'no-clear-effect',
      limit: CAPS.noClearEffect,
      reason: `No clear effect: the ${ciPct}% interval (${signed(impact.ciLowPp, 1)} to ${signed(impact.ciHighPp, 1)}) includes zero, or the gain is under 1 point. A skill without measured impact can not score high.`,
    });
  }
  if (risk.level === 'HIGH') {
    caps.push({
      code: 'high-risk',
      limit: CAPS.highRisk,
      reason: `High risk: the static scan found ${high} high and ${medium} medium findings. A HIGH risk flag caps the score, however effective the skill is.`,
    });
  } else if (risk.level === 'MEDIUM') {
    caps.push({
      code: 'medium-risk',
      limit: CAPS.mediumRisk,
      reason: `Medium risk: the static scan found ${medium} medium findings. A MEDIUM risk flag caps the score until they are reviewed.`,
    });
  }
  return caps;
}

/**
 * Score a result from its three parts.
 *
 * Components: Impact 0–60, Cost 0–25, Risk 0–15 (LOW 15, MEDIUM 8, HIGH 0).
 * Total = round(sum of unrounded components), then every matching cap applies.
 */
export function scoreSkill(input: { impact: ImpactResult; cost: CostResult; risk: ScanResult }): ScoreResult {
  const { impact, cost, risk } = input;

  const delta = Number.isFinite(impact.deltaPp) ? impact.deltaPp : 0;
  const impactRaw = impact.verdict === 'helps' ? (60 * Math.min(Math.max(delta, 0), 20)) / 20 : 0;

  const tokensPenalty = 0.3 * Math.max(0, cost.tokensDeltaPct ?? 0);
  const stepsPenalty = 0.25 * Math.max(0, cost.stepsDeltaPct ?? 0);
  const secondsPenalty = 1.0 * Math.max(0, cost.secondsDelta ?? 0);
  const costRaw = 25 - Math.min(25, tokensPenalty + stepsPenalty + secondsPenalty);

  const riskRaw = risk.level === 'LOW' ? 15 : risk.level === 'MEDIUM' ? 8 : 0;

  const components: ScoreComponents = {
    impact: round(clamp(impactRaw, 0, 60), 1),
    cost: round(clamp(costRaw, 0, 25), 1),
    risk: riskRaw,
  };

  const raw = impactRaw + costRaw + riskRaw;
  let total = clamp(Math.round(raw), 0, 100);
  const caps = buildCaps(impact, risk);
  for (const cap of caps) total = Math.min(total, cap.limit);
  total = clamp(total, 0, 100);

  const grade = gradeFor(total);
  const headline =
    impact.verdict === 'no-clear-effect' ? 'No clear effect vs no skill' : `${signed(delta, 1)}% task success vs no skill`;
  const { strengths, fixes } = buildAdvice({ impact, cost, risk });

  return {
    total,
    grade,
    components,
    caps,
    verdict: impact.verdict,
    headline,
    strengths,
    fixes,
    modelVersion: SCORE_MODEL_VERSION,
  };
}

/* ------------------------------------------------------------------ */
/* Whole result                                                        */
/* ------------------------------------------------------------------ */

/**
 * Score a full run: summarize each task, pool both sides, compute impact and
 * cost, then apply the score model. Runs that do not belong to a listed task
 * still count in the pooled totals.
 */
export function scoreResult(
  tasks: Task[],
  runs: RunRecord[],
  risk: ScanResult,
  runsPerSide: number,
): { impact: ImpactResult; cost: CostResult; tasks: ResultTask[]; score: ScoreResult } {
  const allRuns = Array.isArray(runs) ? runs : [];
  const taskResults: ResultTask[] = tasks.map((task) => {
    const taskRuns = allRuns.filter((r) => r.taskId === task.id);
    const baseline = summarizeSide(taskRuns, 'baseline');
    const skill = summarizeSide(taskRuns, 'skill');
    const bRate = baseline.runs > 0 ? baseline.successes / baseline.runs : 0;
    const sRate = skill.runs > 0 ? skill.successes / skill.runs : 0;
    return {
      id: task.id,
      title: task.title,
      category: task.category,
      goal: task.goal,
      baseline,
      skill,
      deltaPp: round((sRate - bRate) * 100, 1),
    };
  });

  const pooledBase = summarizeSide(allRuns, 'baseline');
  const pooledSkill = summarizeSide(allRuns, 'skill');
  const impact = computeImpact(pooledBase, pooledSkill, runsPerSide);
  const cost = computeCost(pooledBase, pooledSkill);
  const score = scoreSkill({ impact, cost, risk });
  return { impact, cost, tasks: taskResults, score };
}
