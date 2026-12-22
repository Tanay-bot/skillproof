/**
 * Offline simulator adapter ("scripted").
 *
 * It exists so the whole pipeline (sandbox, runner, scoring, report, site) can
 * be tested and demoed without model API keys. It is NOT a measurement of a
 * skill: results built from it carry engine.simulated = true and are labeled
 * "simulated" / "demo" everywhere.
 *
 * Model:
 *  - boost: derived from sha256(SKILL.md) mapped to [-0.08, +0.28]
 *  - solve probability p = clamp(task.sim.baseline + (skill ? boost : 0), 0.02, 0.98)
 *  - each (skill, task, side, run) has its own deterministic PRNG stream
 *  - when "solved", the simulator applies the task's reference solution.sh, so
 *    the runner's check.sh still decides success for real.
 *  - cost model: skill runs pay for reading SKILL.md (120 + 1.2 * words tokens,
 *    capped at 4000) and one extra step.
 */
import { createHash } from 'node:crypto';
import type {
  AdapterAvailability,
  AdapterOptions,
  AgentAdapter,
  InstalledSkill,
  RunResult,
  Sandbox,
  Task,
} from '../../core/types.js';
import { clamp } from '../../core/util.js';
import { buildCommand, clampLog, roundTo, shellQuote } from './util.js';

const SIM_MODEL = 'sim-1';

/** First 4 bytes of sha256(text) as an unsigned 32-bit integer. */
function hash32(text: string): number {
  const digest = createHash('sha256').update(text, 'utf8').digest();
  return digest.readUInt32BE(0);
}

/** Small deterministic PRNG (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Skill "quality" boost in [-0.08, +0.28], deterministic from SKILL.md content. */
export function skillBoostFromContent(skillMd: string): number {
  const u = hash32(skillMd) / 0xffffffff;
  return roundTo(-0.08 + u * 0.36, 4);
}

/** Solve probability for one run. */
export function solveProbability(baseline: number, boost: number): number {
  return roundTo(clamp(baseline + boost, 0.02, 0.98), 4);
}

function countWords(text: string): number {
  return text.split(/\s+/).filter((w) => w.length > 0).length;
}

async function runScripted(
  task: Task,
  skill: InstalledSkill | null,
  sandbox: Sandbox,
  options: AdapterOptions,
): Promise<RunResult> {
  const side = skill ? 'skill' : 'baseline';
  const skillId = skill ? skill.name : 'baseline';

  let skillMd = '';
  if (skill) {
    try {
      skillMd = await sandbox.readFile(`${skill.sandboxPath}/SKILL.md`);
    } catch {
      skillMd = '';
    }
  }

  const boost = skill ? skillBoostFromContent(skillMd) : 0;
  const p = solveProbability(task.sim.baseline, boost);
  const rng = mulberry32(hash32(`${skillId}|${task.id}|${side}|${options.run}`));

  const solved = rng() < p;
  const stepsBase = 6 + Math.floor(rng() * 7); // 6..12
  const jitterIn = 0.85 + rng() * 0.3;
  const jitterOut = 0.85 + rng() * 0.3;
  const jitterSec = rng();
  const jitterTokens = rng();

  const words = skill ? Math.min(countWords(skillMd), 6000) : 0;
  const skillTokens = skill ? Math.min(4000, 120 + Math.round(1.2 * words)) : 0;
  const steps = stepsBase + (skill ? 1 : 0);
  const tokensIn = Math.round((1400 + 120 * stepsBase + 40 * jitterTokens) * jitterIn) + skillTokens;
  const tokensOut = Math.round((180 + 25 * steps + 10) * jitterOut + 20 * jitterTokens);
  const seconds = roundTo(steps * 1.1 + jitterSec * 2.5, 2);

  const lines: string[] = [
    `[scripted] side=${side} task=${task.id} run=${options.run} solved=${solved} p=${p.toFixed(3)} boost=${boost.toFixed(3)}`,
    `[scripted] steps=${steps} tokens_in=${tokensIn} tokens_out=${tokensOut} seconds=${seconds}`,
  ];
  if (skill) lines.push(`[scripted] skill=${skill.name} words=${words} skill_tokens=${skillTokens}`);

  let error: string | undefined;
  let timedOut = false;
  let applied = false;

  if (solved) {
    if (task.hasSolution === false) {
      error = 'Simulator could not apply solution.sh: the task has no reference solution.';
      lines.push('[scripted] missing solution.sh');
    } else {
      const solutionPath = `.skillproof-tests/${task.id}/solution.sh`;
      try {
        const res = await sandbox.exec(`bash ${shellQuote(solutionPath)}`, { cwd: '.', timeoutMs: 30000 });
        applied = res.exitCode === 0 && !res.timedOut;
        timedOut = res.timedOut;
        if (applied) {
          lines.push('[scripted] applied solution.sh');
        } else {
          error = `Simulator: solution.sh failed (exit ${res.exitCode}${res.timedOut ? ', timed out' : ''}).`;
          lines.push(`[scripted] solution.sh exit=${res.exitCode}${res.timedOut ? ' timed_out' : ''}`);
          const stderr = (res.stderr ?? '').trim();
          if (stderr) lines.push(`[stderr] ${stderr.slice(0, 500)}`);
        }
      } catch (err) {
        error = `Simulator: solution.sh failed: ${err instanceof Error ? err.message : String(err)}`;
        lines.push(`[scripted] ${error}`);
      }
    }
  }

  return {
    success: solved && applied,
    tokensIn,
    tokensOut,
    steps,
    seconds,
    log: clampLog(lines),
    model: SIM_MODEL,
    timedOut,
    ...(error ? { error } : {}),
  };
}

export const scripted: AgentAdapter = {
  name: 'scripted',
  label: 'Offline simulator',
  skillDir: '.skillproof-skill',
  defaultModel: SIM_MODEL,
  requiredEnv: [],
  simulated: true,
  async detect(): Promise<AdapterAvailability> {
    return { available: true, installed: true, version: '1', missing: [] };
  },
  run: runScripted,
};

/** Re-exported so tests can build the same command without duplicating it. */
export const scriptedSolutionCommand = (taskId: string): string =>
  buildCommand('bash', [`.skillproof-tests/${taskId}/solution.sh`]);
