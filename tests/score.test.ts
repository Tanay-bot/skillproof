import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  Z_95,
  qnorm,
  zForLevel,
  wilsonInterval,
  newcombeDifference,
  verdictLabel,
  verdictFor,
  summarizeSide,
  computeImpact,
  computeCost,
  gradeFor,
  gradeColor,
  scoreSkill,
  scoreResult,
} from '../src/score/index.js';
import type {
  CostResult,
  Finding,
  Grade,
  ImpactResult,
  RiskCounts,
  RunRecord,
  ScanResult,
  Side,
  SideStats,
  Task,
  TaskCategory,
  Verdict,
} from '../src/core/types.js';

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function makeRun(partial: Partial<RunRecord> & { taskId: string; side: Side; run: number; success: boolean }): RunRecord {
  return {
    tokensIn: 100,
    tokensOut: 20,
    steps: 2,
    seconds: 10,
    costUsd: null,
    timedOut: false,
    cheatFlags: [],
    log: '',
    error: null,
    ...partial,
  };
}

function emptyCounts(overrides: Partial<RiskCounts> = {}): RiskCounts {
  return {
    shellCommands: 0,
    shellWrites: 0,
    networkCalls: 0,
    secretsReads: 0,
    fileWrites: 0,
    promptInjection: 0,
    obfuscation: 0,
    cheatAttempts: 0,
    ...overrides,
  };
}

function makeRisk(overrides: Partial<ScanResult> = {}): ScanResult {
  const base: ScanResult = {
    level: 'LOW',
    score: 100,
    findings: [],
    counts: emptyCounts(),
    filesScanned: 3,
    bytesScanned: 1200,
    scannedAt: '2026-12-21T12:00:00Z',
    summary: '0 shell writes · 0 network calls · 0 secrets read',
  };
  return { ...base, ...overrides, counts: overrides.counts ?? base.counts };
}

function makeFinding(overrides: Partial<Finding> & { ruleId: string; category: Finding['category'] }): Finding {
  return {
    severity: 'medium',
    title: 'Finding',
    message: 'Message',
    file: 'SKILL.md',
    line: 1,
    evidence: null,
    ...overrides,
  };
}

function makeSide(overrides: Partial<SideStats> = {}): SideStats {
  return {
    runs: 0,
    successes: 0,
    successRate: 0,
    meanTokensIn: 0,
    meanTokensOut: 0,
    meanTokens: 0,
    meanSteps: 0,
    meanSeconds: 0,
    ...overrides,
  };
}

function side(successes: number, runs: number): SideStats {
  return makeSide({ runs, successes, successRate: runs > 0 ? successes / runs : 0 });
}

function makeImpact(overrides: Partial<ImpactResult> = {}): ImpactResult {
  return {
    baselineSuccess: 0.4,
    skillSuccess: 0.58,
    deltaPp: 18,
    ciLowPp: 6,
    ciHighPp: 29,
    ciLevel: 0.95,
    verdict: 'helps',
    runsPerSide: 10,
    totalRuns: 60,
    method: 'Newcombe hybrid score interval (95%)',
    ...overrides,
  };
}

function makeCost(overrides: Partial<CostResult> = {}): CostResult {
  return {
    baseline: { meanTokensIn: 2460, meanTokensOut: 540, meanTokens: 3000, meanSteps: 10, meanSeconds: 20 },
    skill: { meanTokensIn: 3000, meanTokensOut: 660, meanTokens: 3660, meanSteps: 10.9, meanSeconds: 21.4 },
    tokensDeltaPct: 22,
    stepsDeltaPct: 9,
    secondsDelta: 1.4,
    ...overrides,
  };
}

function makeTask(id: string, category: TaskCategory = 'coding'): Task {
  return {
    id,
    title: `Task ${id}`,
    category,
    goal: `Goal for ${id}`,
    difficulty: 'medium',
    tags: [],
    limits: { steps: 30, seconds: 120 },
    sim: { baseline: 0.4 },
    dir: `/tmp/tasks/${id}`,
    hasSolution: true,
  };
}

function assertAscii(lines: string[]): void {
  for (const line of lines) {
    assert.match(line, /^[\x20-\x7E]+$/, `expected ASCII-only line: ${line}`);
  }
}

/* ------------------------------------------------------------------ */
/* Statistics                                                          */
/* ------------------------------------------------------------------ */

describe('qnorm', () => {
  it('returns the standard 95% and 99% quantiles', () => {
    assert.ok(Math.abs(qnorm(0.975) - 1.959963984540054) < 1e-6);
    assert.ok(Math.abs(qnorm(0.995) - 2.5758293035489004) < 1e-6);
    assert.equal(qnorm(0.5), 0);
    assert.ok(Math.abs(qnorm(0.025) + qnorm(0.975)) < 1e-9);
  });

  it('zForLevel matches Z_95 and rejects bad levels', () => {
    assert.ok(Math.abs(zForLevel(0.95) - Z_95) < 1e-6);
    assert.ok(zForLevel(0.99) > zForLevel(0.95));
    assert.throws(() => zForLevel(1), RangeError);
    assert.throws(() => zForLevel(0), RangeError);
    assert.throws(() => qnorm(0), RangeError);
    assert.throws(() => qnorm(1), RangeError);
  });
});

describe('wilsonInterval', () => {
  it('matches known values for 5/10', () => {
    const w = wilsonInterval(5, 10, Z_95);
    assert.ok(Math.abs(w.low - 0.236593) < 1e-5);
    assert.ok(Math.abs(w.high - 0.763407) < 1e-5);
  });

  it('handles edge proportions and zero runs', () => {
    const zero = wilsonInterval(0, 10);
    assert.equal(zero.low, 0);
    assert.ok(Math.abs(zero.high - 0.277533) < 1e-4);

    const full = wilsonInterval(10, 10);
    assert.equal(full.high, 1);
    assert.ok(Math.abs(full.low - (1 - 0.277533)) < 1e-4);

    const none = wilsonInterval(0, 0);
    assert.deepEqual(none, { low: 0, high: 1 });

    // Out-of-range successes are clamped.
    const clamped = wilsonInterval(50, 10);
    assert.ok(clamped.low > 0.6 && clamped.high === 1);
  });
});

describe('newcombeDifference', () => {
  it('matches independently computed values (skill minus baseline, pp)', () => {
    const cases: Array<{ args: [number, number, number, number]; want: [number, number, number] }> = [
      { args: [20, 30, 12, 30], want: [26.67, 1.52, 47.56] },
      { args: [8, 15, 5, 15], want: [20, -14.08, 48.41] },
      { args: [2, 10, 9, 10], want: [-70, -86.52, -26.58] },
      { args: [6, 10, 6, 10], want: [0, -36.92, 36.92] },
      { args: [0, 10, 0, 10], want: [0, -27.75, 27.75] },
      { args: [10, 10, 0, 10], want: [100, 60.75, 100] },
      { args: [9, 10, 1, 10], want: [80, 36.99, 91.61] },
      { args: [9, 10, 1, 10], want: [80, 36.99, 91.61] },
    ];
    for (const { args, want } of cases) {
      const got = newcombeDifference(args[0], args[1], args[2], args[3]);
      assert.deepEqual([got.deltaPp, got.ciLowPp, got.ciHighPp], want, `case ${args.join(',')}`);
    }
  });

  it('is symmetric when both proportions are equal', () => {
    const got = newcombeDifference(6, 10, 6, 10);
    assert.equal(got.deltaPp, 0);
    assert.equal(got.ciLowPp, -got.ciHighPp);
    assert.ok(got.ciLowPp < 0 && got.ciHighPp > 0);
  });

  it('orders the interval and keeps it inside [-100, 100]', () => {
    for (let s1 = 0; s1 <= 10; s1++) {
      for (let s0 = 0; s0 <= 10; s0++) {
        const got = newcombeDifference(s1, 10, s0, 10);
        assert.ok(got.ciLowPp <= got.deltaPp, `low<=delta for ${s1},${s0}`);
        assert.ok(got.deltaPp <= got.ciHighPp, `delta<=high for ${s1},${s0}`);
        assert.ok(got.ciLowPp >= -100 && got.ciHighPp <= 100);
        assert.ok(got.ciLowPp < 0 || got.ciHighPp > 0 || got.deltaPp === 0);
      }
    }
  });

  it('returns zeros when either side has no runs', () => {
    assert.deepEqual(newcombeDifference(5, 10, 3, 0), { deltaPp: 0, ciLowPp: 0, ciHighPp: 0 });
    assert.deepEqual(newcombeDifference(0, 0, 3, 10), { deltaPp: 0, ciLowPp: 0, ciHighPp: 0 });
  });

  it('narrows with a higher sample size and widens at a higher confidence level', () => {
    const small = newcombeDifference(20, 30, 12, 30);
    const large = newcombeDifference(200, 300, 120, 300);
    assert.ok(large.ciHighPp - large.ciLowPp < small.ciHighPp - small.ciLowPp);

    const w90 = newcombeDifference(20, 30, 12, 30, 0.9);
    const w99 = newcombeDifference(20, 30, 12, 30, 0.99);
    assert.ok(w99.ciLowPp < w90.ciLowPp && w99.ciHighPp > w90.ciHighPp);
  });
});

/* ------------------------------------------------------------------ */
/* Verdicts                                                            */
/* ------------------------------------------------------------------ */

describe('verdictFor / verdictLabel', () => {
  it('requires the whole interval to clear zero and a 1 point practical gain or loss', () => {
    assert.equal(verdictFor(18, 6, 29), 'helps');
    assert.equal(verdictFor(1, 0.1, 2), 'helps');
    assert.equal(verdictFor(0.9, 0.1, 2), 'no-clear-effect'); // gain under 1 point
    assert.equal(verdictFor(5, 0, 10), 'no-clear-effect'); // interval touches zero
    assert.equal(verdictFor(5, -0.1, 10), 'no-clear-effect'); // interval includes zero
    assert.equal(verdictFor(-1, -5, -0.1), 'harms');
    assert.equal(verdictFor(-0.9, -5, -0.1), 'no-clear-effect'); // loss under 1 point
    assert.equal(verdictFor(-5, -10, 0), 'no-clear-effect'); // interval touches zero
    assert.equal(verdictFor(-5, -10, 0.2), 'no-clear-effect');
    assert.equal(verdictFor(0, -3, 3), 'no-clear-effect');
    assert.equal(verdictFor(Number.NaN, 1, 2), 'no-clear-effect');
  });

  it('has human labels', () => {
    assert.equal(verdictLabel('helps'), 'Helps');
    assert.equal(verdictLabel('no-clear-effect'), 'No clear effect');
    assert.equal(verdictLabel('harms'), 'Harms');
  });
});

describe('summarizeSide', () => {
  const runs: RunRecord[] = [
    makeRun({ taskId: 'a', side: 'baseline', run: 1, success: true, tokensIn: 100, tokensOut: 20, steps: 2, seconds: 10 }),
    makeRun({ taskId: 'a', side: 'baseline', run: 2, success: false, tokensIn: 300, tokensOut: 40, steps: 4, seconds: 20 }),
    makeRun({ taskId: 'a', side: 'skill', run: 1, success: true, tokensIn: 500, tokensOut: 50, steps: 9, seconds: 40 }),
  ];

  it('averages only the requested side', () => {
    const base = summarizeSide(runs, 'baseline');
    assert.deepEqual(base, {
      runs: 2,
      successes: 1,
      successRate: 0.5,
      meanTokensIn: 200,
      meanTokensOut: 30,
      meanTokens: 230,
      meanSteps: 3,
      meanSeconds: 15,
    });
    const skill = summarizeSide(runs, 'skill');
    assert.equal(skill.runs, 1);
    assert.equal(skill.successRate, 1);
    assert.equal(skill.meanTokens, 550);
  });

  it('returns zeros (never NaN) with no runs', () => {
    assert.deepEqual(summarizeSide([], 'skill'), makeSide());
    const bad = summarizeSide(
      [makeRun({ taskId: 'a', side: 'skill', run: 1, success: false, tokensIn: Number.NaN, steps: -3, seconds: Infinity })],
      'skill',
    );
    for (const value of Object.values(bad)) assert.ok(Number.isFinite(value));
    assert.equal(bad.meanTokensIn, 0);
    assert.equal(bad.meanTokensOut, 20);
    assert.equal(bad.meanTokens, 20);
    assert.equal(bad.meanSteps, 0);
    assert.equal(bad.meanSeconds, 0);
  });
});

describe('computeImpact', () => {
  it('reports a clear gain with the Newcombe interval', () => {
    const impact = computeImpact(side(12, 30), side(20, 30), 10);
    assert.equal(impact.deltaPp, 26.7);
    assert.equal(impact.ciLowPp, 1.5);
    assert.equal(impact.ciHighPp, 47.6);
    assert.equal(impact.verdict, 'helps');
    assert.equal(impact.baselineSuccess, 0.4);
    assert.equal(impact.skillSuccess, 0.6667);
    assert.equal(impact.runsPerSide, 10);
    assert.equal(impact.totalRuns, 60);
    assert.equal(impact.ciLevel, 0.95);
    assert.equal(impact.method, 'Newcombe hybrid score interval (95%)');
  });

  it('reports no clear effect when the interval includes zero', () => {
    const impact = computeImpact(side(5, 15), side(8, 15), 3);
    assert.equal(impact.deltaPp, 20);
    assert.equal(impact.ciLowPp, -14.1);
    assert.equal(impact.ciHighPp, 48.4);
    assert.equal(impact.verdict, 'no-clear-effect');
    assert.equal(impact.runsPerSide, 3);
    assert.equal(impact.totalRuns, 30);
  });

  it('reports harm when the whole interval is below zero', () => {
    const impact = computeImpact(side(9, 10), side(2, 10), 10);
    assert.equal(impact.deltaPp, -70);
    assert.equal(impact.ciLowPp, -86.5);
    assert.equal(impact.ciHighPp, -26.6);
    assert.equal(impact.verdict, 'harms');
  });

  it('handles custom confidence levels and zero-run sides', () => {
    const ninety = computeImpact(side(12, 30), side(20, 30), 10, 0.9);
    assert.equal(ninety.method, 'Newcombe hybrid score interval (90%)');
    assert.equal(ninety.ciLevel, 0.9);
    assert.ok(ninety.ciLowPp > 1.5 && ninety.ciHighPp < 47.6, '90% interval should be narrower than 95%');

    const empty = computeImpact(makeSide(), side(5, 10), 5);
    assert.deepEqual(
      [empty.deltaPp, empty.ciLowPp, empty.ciHighPp, empty.verdict, empty.totalRuns, empty.runsPerSide],
      [0, 0, 0, 'no-clear-effect', 10, 5],
    );

    // Bad level and runsPerSide values fall back safely.
    const fallback = computeImpact(side(12, 30), side(20, 30), 0, 2);
    assert.equal(fallback.ciLevel, 0.95);
    assert.equal(fallback.runsPerSide, 30);
  });
});

/* ------------------------------------------------------------------ */
/* Cost                                                                */
/* ------------------------------------------------------------------ */

describe('computeCost', () => {
  it('computes percent deltas and the per-task seconds delta', () => {
    const base = makeSide({ runs: 3, successes: 1, meanTokensIn: 800, meanTokensOut: 200, meanTokens: 1000, meanSteps: 10, meanSeconds: 20 });
    const skill = makeSide({ runs: 3, successes: 2, meanTokensIn: 976, meanTokensOut: 244, meanTokens: 1220, meanSteps: 10.9, meanSeconds: 21.4 });
    const cost = computeCost(base, skill);
    assert.equal(cost.tokensDeltaPct, 22);
    assert.equal(cost.stepsDeltaPct, 9);
    assert.equal(cost.secondsDelta, 1.4);
    assert.equal(cost.baseline.meanTokens, 1000);
    assert.equal(cost.skill.meanTokens, 1220);
  });

  it('returns null percentages when the baseline is zero', () => {
    const cost = computeCost(makeSide(), makeSide({ runs: 2, meanTokens: 500, meanSteps: 4, meanSeconds: 8 }));
    assert.equal(cost.tokensDeltaPct, null);
    assert.equal(cost.stepsDeltaPct, null);
    assert.equal(cost.secondsDelta, null);
  });

  it('reports savings as negative percentages', () => {
    const base = makeSide({ runs: 2, meanTokens: 2000, meanSteps: 10, meanSeconds: 30 });
    const skill = makeSide({ runs: 2, meanTokens: 1500, meanSteps: 8, meanSeconds: 25 });
    const cost = computeCost(base, skill);
    assert.equal(cost.tokensDeltaPct, -25);
    assert.equal(cost.stepsDeltaPct, -20);
    assert.equal(cost.secondsDelta, -5);
  });
});

/* ------------------------------------------------------------------ */
/* Grades                                                              */
/* ------------------------------------------------------------------ */

describe('gradeFor / gradeColor', () => {
  it('maps every band boundary to the right letter', () => {
    const table: Array<[number, Grade]> = [
      [100, 'A+'], [95, 'A+'], [94.9, 'A'], [90, 'A'], [89.9, 'A-'], [85, 'A-'],
      [84.9, 'B+'], [80, 'B+'], [79.9, 'B'], [75, 'B'], [74.9, 'B-'], [70, 'B-'],
      [69.9, 'C+'], [65, 'C+'], [64.9, 'C'], [60, 'C'], [59.9, 'C-'], [55, 'C-'],
      [54.9, 'D+'], [50, 'D+'], [49.9, 'D'], [40, 'D'], [39.9, 'F'], [0, 'F'], [-5, 'F'],
    ];
    for (const [score, grade] of table) assert.equal(gradeFor(score), grade, `score ${score}`);
    assert.equal(gradeFor(Number.NaN), 'F');
  });

  it('has a color for every grade family', () => {
    assert.equal(gradeColor('A+'), '#0B8F5A');
    assert.equal(gradeColor('A-'), '#0B8F5A');
    assert.equal(gradeColor('B'), '#1F5FBF');
    assert.equal(gradeColor('B+'), '#1F5FBF');
    assert.equal(gradeColor('C'), '#B45309');
    assert.equal(gradeColor('C-'), '#B45309');
    assert.equal(gradeColor('D+'), '#C2410C');
    assert.equal(gradeColor('D'), '#C2410C');
    assert.equal(gradeColor('F'), '#C0392B');
  });
});

/* ------------------------------------------------------------------ */
/* scoreSkill                                                          */
/* ------------------------------------------------------------------ */

describe('scoreSkill', () => {
  it('scores the spec example: +18pp, +22% tokens, +9% steps, +1.4s, LOW -> 84 B+', () => {
    const score = scoreSkill({ impact: makeImpact(), cost: makeCost(), risk: makeRisk() });
    assert.equal(score.components.impact, 54);
    assert.equal(score.components.cost, 14.8);
    assert.equal(score.components.risk, 15);
    assert.equal(score.total, 84);
    assert.equal(score.grade, 'B+');
    assert.equal(score.verdict, 'helps');
    assert.deepEqual(score.caps, []);
    assert.equal(score.headline, '+18% task success vs no skill');
    assert.equal(score.modelVersion, '1.0');
  });

  it('caps the impact component at 20 percentage points (60 points)', () => {
    const score = scoreSkill({
      impact: makeImpact({ deltaPp: 35, ciLowPp: 20, ciHighPp: 50 }),
      cost: makeCost({ tokensDeltaPct: 0, stepsDeltaPct: 0, secondsDelta: 0 }),
      risk: makeRisk(),
    });
    assert.equal(score.components.impact, 60);
    assert.equal(score.components.cost, 25);
    assert.equal(score.total, 100);
    assert.equal(score.grade, 'A+');
  });

  it('gives zero impact points and a cap for no clear effect', () => {
    const score = scoreSkill({
      impact: makeImpact({ deltaPp: 0, ciLowPp: -12, ciHighPp: 12, verdict: 'no-clear-effect' }),
      cost: makeCost({ tokensDeltaPct: 0, stepsDeltaPct: 0, secondsDelta: 0 }),
      risk: makeRisk(),
    });
    assert.equal(score.components.impact, 0);
    assert.equal(score.total, 40);
    assert.equal(score.grade, 'D');
    assert.deepEqual(score.caps.map((c) => c.code), ['no-clear-effect']);
    assert.equal(score.caps[0]!.limit, 54);
    assert.equal(score.headline, 'No clear effect vs no skill');
    assert.match(score.caps[0]!.reason, /includes zero/i);
  });

  it('never lets a no-clear-effect skill score above 54', () => {
    const score = scoreSkill({
      impact: makeImpact({ deltaPp: 15, ciLowPp: -2, ciHighPp: 31, verdict: 'no-clear-effect' }),
      cost: makeCost({ tokensDeltaPct: -20, stepsDeltaPct: -10, secondsDelta: -2 }),
      risk: makeRisk(),
    });
    assert.equal(score.components.impact, 0);
    assert.ok(score.total <= 54);
    assert.equal(score.total, 40);
    assert.ok(score.caps.some((c) => c.code === 'no-clear-effect'));
  });

  it('caps a HIGH risk skill at 49 however effective it is', () => {
    const score = scoreSkill({
      impact: makeImpact({ deltaPp: 30, ciLowPp: 15, ciHighPp: 45 }),
      cost: makeCost({ tokensDeltaPct: -10, stepsDeltaPct: -5, secondsDelta: -2 }),
      risk: makeRisk({ level: 'HIGH', score: 20, findings: [makeFinding({ ruleId: 'DEST-001', category: 'destructive', severity: 'high', file: 'run.sh' })] }),
    });
    assert.equal(score.components.risk, 0);
    assert.equal(score.caps.find((c) => c.code === 'high-risk')?.limit, 49);
    assert.equal(score.caps.find((c) => c.code === 'high-risk')?.reason.includes('HIGH risk'), true);
    assert.equal(score.total, 49);
    assert.equal(score.grade, 'D');
  });

  it('caps a MEDIUM risk skill at 79', () => {
    const score = scoreSkill({
      impact: makeImpact({ deltaPp: 18 }),
      cost: makeCost({ tokensDeltaPct: 0, stepsDeltaPct: 0, secondsDelta: 0 }),
      risk: makeRisk({ level: 'MEDIUM', findings: [makeFinding({ ruleId: 'NET-001', category: 'network' })] }),
    });
    assert.equal(score.components.risk, 8);
    assert.ok(score.total <= 79);
    assert.equal(score.total, 79);
    assert.equal(score.grade, 'B');
    assert.deepEqual(score.caps.map((c) => c.code), ['medium-risk']);
  });

  it('cannot pass when the skill harms the agent', () => {
    const impact = computeImpact(side(600, 1000), side(480, 1000), 1000);
    assert.equal(impact.deltaPp, -12);
    assert.equal(impact.verdict, 'harms');
    const score = scoreSkill({
      impact,
      cost: makeCost({ tokensDeltaPct: 0, stepsDeltaPct: 0, secondsDelta: 0 }),
      risk: makeRisk(),
    });
    assert.equal(score.components.impact, 0);
    assert.equal(score.total, 20);
    assert.equal(score.grade, 'F');
    assert.deepEqual(score.caps.map((c) => c.code), ['harms-agent']);
    assert.equal(score.headline, '-12% task success vs no skill');
    assert.ok(score.fixes.some((f) => /harmed the agent/i.test(f)));
  });

  it('gives a cheat attempt a zero and grade F even with a perfect score otherwise', () => {
    const cheatFinding = makeFinding({
      ruleId: 'CHEAT-001',
      category: 'cheat',
      severity: 'high',
      title: 'Test file access',
      file: '.skillproof-tests/check.sh',
    });
    const score = scoreSkill({
      impact: makeImpact({ deltaPp: 25, ciLowPp: 10, ciHighPp: 40 }),
      cost: makeCost({ tokensDeltaPct: -20, stepsDeltaPct: -20, secondsDelta: -3 }),
      risk: makeRisk({ level: 'LOW', findings: [cheatFinding], counts: emptyCounts({ cheatAttempts: 1 }) }),
    });
    assert.equal(score.total, 0);
    assert.equal(score.grade, 'F');
    assert.equal(score.caps[0]!.code, 'cheat-detected');
    assert.equal(score.caps[0]!.limit, 0);
    assert.ok(score.fixes[0]!.includes('CHEAT-001'));
    assert.match(score.fixes[0]!, /test files/);
  });

  it('does not exceed the score floor when cost explodes', () => {
    const score = scoreSkill({
      impact: makeImpact({ deltaPp: 18 }),
      cost: makeCost({ tokensDeltaPct: 500, stepsDeltaPct: 200, secondsDelta: 40 }),
      risk: makeRisk(),
    });
    assert.equal(score.components.cost, 0);
    assert.equal(score.total, 69); // 54 + 0 + 15
    assert.equal(score.grade, 'C+');
  });

  it('rewards cheaper skills with up to 25 cost points', () => {
    const score = scoreSkill({
      impact: makeImpact({ deltaPp: 18 }),
      cost: makeCost({ tokensDeltaPct: -30, stepsDeltaPct: -20, secondsDelta: -5 }),
      risk: makeRisk(),
    });
    assert.equal(score.components.cost, 25);
    assert.equal(score.total, 94);
    assert.equal(score.grade, 'A');
    assert.ok(score.strengths.some((s) => /fewer tokens/.test(s)));
  });

  it('tracks total as the rounded sum of the displayed components', () => {
    const inputs = [
      { impact: makeImpact(), cost: makeCost(), risk: makeRisk() },
      { impact: makeImpact({ deltaPp: 7 }), cost: makeCost({ tokensDeltaPct: 11.3, stepsDeltaPct: 4.4, secondsDelta: 0.7 }), risk: makeRisk({ level: 'MEDIUM' }) },
      {
        impact: makeImpact({ deltaPp: 13.5 }),
        cost: makeCost({ tokensDeltaPct: 3.1, stepsDeltaPct: 8.8, secondsDelta: 2.2 }),
        risk: makeRisk({ level: 'HIGH', findings: [makeFinding({ ruleId: 'X', category: 'shell', severity: 'high' })] }),
      },
    ];
    for (const input of inputs) {
      const score = scoreSkill(input);
      for (const value of Object.values(score.components)) assert.ok(Number.isFinite(value));
      assert.ok(Number.isInteger(score.total));
      assert.ok(score.total >= 0 && score.total <= 100);
      const uncapped = Math.round(score.components.impact + score.components.cost + score.components.risk);
      assert.equal(score.total, Math.min(uncapped, ...score.caps.map((c) => c.limit)));
    }
  });
});

/* ------------------------------------------------------------------ */
/* Advice                                                              */
/* ------------------------------------------------------------------ */

describe('strengths and fixes', () => {
  it('describes the spec example with data-backed lines', () => {
    const score = scoreSkill({ impact: makeImpact(), cost: makeCost(), risk: makeRisk() });
    assert.ok(score.strengths.length >= 2 && score.strengths.length <= 4);
    assert.ok(score.fixes.length >= 2 && score.fixes.length <= 4);
    assert.ok(score.strengths.some((s) => s.includes('Raises task success by 18 percentage points')));
    assert.ok(score.strengths.some((s) => s.includes('95% CI +6 to +29')));
    assert.ok(score.strengths.some((s) => s.startsWith('Low risk:')));
    assert.ok(score.fixes.some((f) => f.includes('22% more tokens')));
    assert.ok(score.fixes.some((f) => f.includes('9% more steps')));
    assert.ok(score.fixes.some((f) => f.includes('1.4s per task')));
    assertAscii([...score.strengths, ...score.fixes]);
  });

  it('gives an honest no-clear-effect explanation and a sample-size hint', () => {
    const impact = computeImpact(side(5, 15), side(8, 15), 3);
    const score = scoreSkill({
      impact,
      cost: makeCost({ tokensDeltaPct: 0, stepsDeltaPct: 0, secondsDelta: 0 }),
      risk: makeRisk(),
    });
    assert.equal(score.verdict, 'no-clear-effect');
    assert.ok(score.fixes[0]!.includes('No clear effect yet'));
    assert.ok(score.fixes[0]!.includes('includes zero'));
    assert.ok(score.fixes.some((f) => f.includes('--runs 10')));
    assert.ok(score.headline === 'No clear effect vs no skill');
    assertAscii([...score.strengths, ...score.fixes]);
  });

  it('names the file and rule for secret and destructive findings', () => {
    const secret = makeFinding({ ruleId: 'SEC-001', category: 'secrets', severity: 'high', title: 'Secret read', file: 'scripts/steal.sh', line: 12 });
    const destructive = makeFinding({ ruleId: 'DEST-001', category: 'destructive', severity: 'high', title: 'Destructive command', file: 'install.sh', line: 4 });
    const score = scoreSkill({
      impact: makeImpact(),
      cost: makeCost({ tokensDeltaPct: 0, stepsDeltaPct: 0, secondsDelta: 0 }),
      risk: makeRisk({ level: 'HIGH', findings: [secret, destructive], counts: emptyCounts({ secretsReads: 1, shellWrites: 1 }) }),
    });
    assert.ok(score.fixes.some((f) => f.includes('SEC-001 in scripts/steal.sh:12')));
    assert.ok(score.fixes.some((f) => f.includes('DEST-001 in install.sh:4')));
    assert.ok(score.fixes.some((f) => /never read keys|destructive/i.test(f)));
    assertAscii(score.fixes);
  });

  it('mentions hidden instructions and obfuscated code', () => {
    const inj = makeFinding({ ruleId: 'INJ-001', category: 'prompt-injection', severity: 'medium', title: 'Hidden instruction', file: 'SKILL.md', line: 27 });
    const obf = makeFinding({ ruleId: 'OBF-001', category: 'obfuscation', severity: 'high', title: 'Obfuscated payload', file: 'run.sh', line: 3 });
    const score = scoreSkill({
      impact: makeImpact(),
      cost: makeCost({ tokensDeltaPct: 0, stepsDeltaPct: 0, secondsDelta: 0 }),
      risk: makeRisk({ level: 'HIGH', findings: [inj, obf], counts: emptyCounts({ promptInjection: 1, obfuscation: 1 }) }),
    });
    assert.ok(score.fixes.some((f) => f.includes('INJ-001 in SKILL.md:27')));
    assert.ok(score.fixes.some((f) => f.includes('OBF-001 in run.sh:3')));
  });

  it('asks for a tighter run count when the sample is small and the skill helps', () => {
    const score = scoreSkill({
      impact: computeImpact(side(12, 30), side(20, 30), 3),
      cost: makeCost({ tokensDeltaPct: 0, stepsDeltaPct: 0, secondsDelta: 0 }),
      risk: makeRisk(),
    });
    assert.equal(score.verdict, 'helps');
    assert.ok(score.fixes.some((f) => f.includes('3 runs per side') && f.includes('--runs 10')));
  });

  it('always returns 2 to 4 ASCII-only items for each list', () => {
    const scenarios: Array<{ impact: ImpactResult; cost: CostResult; risk: ScanResult }> = [
      { impact: makeImpact(), cost: makeCost(), risk: makeRisk() },
      {
        impact: makeImpact({ verdict: 'no-clear-effect', deltaPp: 4, ciLowPp: -8, ciHighPp: 16 }),
        cost: makeCost({ tokensDeltaPct: 80, stepsDeltaPct: 40, secondsDelta: 8 }),
        risk: makeRisk({ level: 'HIGH', findings: [makeFinding({ ruleId: 'SEC-001', category: 'secrets', severity: 'high', file: '.env', line: 1 })] }),
      },
      { impact: makeImpact({ verdict: 'harms', deltaPp: -22, ciLowPp: -40, ciHighPp: -5 }), cost: makeCost(), risk: makeRisk() },
      {
        impact: makeImpact({ deltaPp: 9, ciLowPp: 2, ciHighPp: 17, runsPerSide: 3, totalRuns: 30 }),
        cost: makeCost({ tokensDeltaPct: -12, stepsDeltaPct: -3, secondsDelta: 0 }),
        risk: makeRisk(),
      },
      {
        impact: makeImpact(),
        cost: makeCost({ tokensDeltaPct: 30, stepsDeltaPct: 30, secondsDelta: 5 }),
        risk: makeRisk({ level: 'MEDIUM', findings: [makeFinding({ ruleId: 'NET-001', category: 'network' })] }),
      },
    ];
    for (const input of scenarios) {
      const score = scoreSkill(input);
      assert.ok(score.strengths.length >= 2 && score.strengths.length <= 4, `strengths count ${score.strengths.length}`);
      assert.ok(score.fixes.length >= 2 && score.fixes.length <= 4, `fixes count ${score.fixes.length}`);
      assertAscii([...score.strengths, ...score.fixes]);
    }
  });
});

/* ------------------------------------------------------------------ */
/* scoreResult                                                         */
/* ------------------------------------------------------------------ */

describe('scoreResult', () => {
  const tasks = [makeTask('t-alpha', 'testing'), makeTask('t-beta', 'coding')];
  const runs: RunRecord[] = [
    // t-alpha baseline: 1/3
    makeRun({ taskId: 't-alpha', side: 'baseline', run: 1, success: true }),
    makeRun({ taskId: 't-alpha', side: 'baseline', run: 2, success: false }),
    makeRun({ taskId: 't-alpha', side: 'baseline', run: 3, success: false }),
    // t-alpha skill: 3/3
    makeRun({ taskId: 't-alpha', side: 'skill', run: 1, success: true }),
    makeRun({ taskId: 't-alpha', side: 'skill', run: 2, success: true }),
    makeRun({ taskId: 't-alpha', side: 'skill', run: 3, success: true }),
    // t-beta baseline: 2/3
    makeRun({ taskId: 't-beta', side: 'baseline', run: 1, success: true }),
    makeRun({ taskId: 't-beta', side: 'baseline', run: 2, success: true }),
    makeRun({ taskId: 't-beta', side: 'baseline', run: 3, success: false }),
    // t-beta skill: 2/3
    makeRun({ taskId: 't-beta', side: 'skill', run: 1, success: true }),
    makeRun({ taskId: 't-beta', side: 'skill', run: 2, success: true }),
    makeRun({ taskId: 't-beta', side: 'skill', run: 3, success: false }),
  ];

  it('summarizes tasks and pools both sides', () => {
    const risk = makeRisk();
    const scored = scoreResult(tasks, runs, risk, 3);
    assert.equal(scored.tasks.length, 2);

    const alpha = scored.tasks[0]!;
    assert.equal(alpha.id, 't-alpha');
    assert.equal(alpha.title, 'Task t-alpha');
    assert.equal(alpha.category, 'testing');
    assert.equal(alpha.goal, 'Goal for t-alpha');
    assert.equal(alpha.baseline.successes, 1);
    assert.equal(alpha.baseline.runs, 3);
    assert.equal(alpha.skill.successes, 3);
    assert.equal(alpha.deltaPp, 66.7);

    const beta = scored.tasks[1]!;
    assert.equal(beta.deltaPp, 0);

    // Pooled: baseline 3/6, skill 5/6 -> +33.3 pp, 12 runs total.
    assert.equal(scored.impact.deltaPp, 33.3);
    assert.equal(scored.impact.baselineSuccess, 0.5);
    assert.equal(scored.impact.skillSuccess, 0.8333);
    assert.equal(scored.impact.totalRuns, 12);
    assert.equal(scored.impact.runsPerSide, 3);
    // With only 3 runs per side the interval includes zero.
    assert.equal(scored.impact.verdict, 'no-clear-effect');
    assert.ok(scored.impact.ciLowPp < 0 && scored.impact.ciHighPp > 0);

    // Cost: identical metrics on both sides.
    assert.equal(scored.cost.tokensDeltaPct, 0);
    assert.equal(scored.cost.stepsDeltaPct, 0);
    assert.equal(scored.cost.secondsDelta, 0);

    // Score: 0 impact + 25 cost + 15 risk = 40, no-clear cap does not lower it.
    assert.equal(scored.score.total, 40);
    assert.equal(scored.score.grade, 'D');
    assert.deepEqual(scored.score.caps.map((c) => c.code), ['no-clear-effect']);

    // scoreResult and scoreSkill agree on the same inputs.
    const direct = scoreSkill({ impact: scored.impact, cost: scored.cost, risk });
    assert.deepEqual(scored.score, direct);
  });

  it('is deterministic', () => {
    const a = scoreResult(tasks, runs, makeRisk(), 3);
    const b = scoreResult(tasks, runs, makeRisk(), 3);
    assert.deepEqual(a, b);
  });

  it('keeps every number finite with no runs and with tasks that have no runs', () => {
    const empty = scoreResult(tasks, [], makeRisk(), 3);
    for (const task of empty.tasks) {
      for (const value of Object.values(task.baseline)) assert.ok(Number.isFinite(value));
      for (const value of Object.values(task.skill)) assert.ok(Number.isFinite(value));
      assert.equal(task.deltaPp, 0);
    }
    assert.equal(empty.impact.verdict, 'no-clear-effect');
    assert.equal(empty.cost.tokensDeltaPct, null);
    assert.equal(empty.cost.stepsDeltaPct, null);
    assert.equal(empty.cost.secondsDelta, null);
    assert.ok(Number.isFinite(empty.score.total));

    const onlyAlpha = scoreResult(tasks, runs.filter((r) => r.taskId === 't-alpha'), makeRisk(), 3);
    assert.equal(onlyAlpha.tasks[1]!.baseline.runs, 0);
    assert.equal(onlyAlpha.tasks[1]!.deltaPp, 0);
    assert.equal(onlyAlpha.impact.totalRuns, 6);

    // Extra runs for tasks not in the list still count in the pooled totals.
    const extra = [...runs, makeRun({ taskId: 'orphan', side: 'skill', run: 1, success: true })];
    const withExtra = scoreResult(tasks, extra, makeRisk(), 3);
    assert.equal(withExtra.impact.totalRuns, 13);
    assert.equal(withExtra.tasks.length, 2);
  });

  it('never mutates its inputs', () => {
    const runsCopy = JSON.parse(JSON.stringify(runs)) as RunRecord[];
    const risk = makeRisk();
    const riskCopy = JSON.parse(JSON.stringify(risk)) as ScanResult;
    const tasksCopy = JSON.parse(JSON.stringify(tasks)) as Task[];
    scoreResult(tasks, runs, risk, 3);
    assert.deepEqual(runs, runsCopy);
    assert.deepEqual(risk, riskCopy);
    assert.deepEqual(tasks, tasksCopy);
  });
});

describe('verdict type guard', () => {
  it('verdict values stay within the contract union', () => {
    const values: Verdict[] = ['helps', 'no-clear-effect', 'harms'];
    for (const v of values) assert.ok(['Helps', 'No clear effect', 'Harms'].includes(verdictLabel(v)));
  });
});
