/**
 * Assembles and validates the published result document.
 */
import type {
  CostResult,
  ImpactResult,
  ResultDocument,
  ResultTask,
  RunRecord,
  RunnerEnvironment,
  ScanResult,
  ScoreResult,
  Skill,
  Tier,
} from '../core/types.js';
import { SCHEMA_VERSION } from '../core/types.js';
import { isoSeconds, parseId } from '../core/util.js';
import { assertValidResult } from '../schema/index.js';
import { badgeSvgPath, badgeUrl, pagePath, pageUrl } from './paths.js';

export interface BuildResultInput {
  skill: Skill;
  scan: ScanResult;
  scored: {
    impact: ImpactResult;
    cost: CostResult;
    tasks: ResultTask[];
    score: ScoreResult;
  };
  runs: RunRecord[];
  environment: RunnerEnvironment;
  tier: Tier;
  /** Defaults to now (UTC, whole seconds). */
  checkedAt?: string;
  /** Defaults to siteUrl(). */
  baseUrl?: string;
}

/**
 * Builds the ResultDocument, fills badge URLs and runtime cheat counts, then
 * validates against `schema/result.schema.json`. Throws SchemaError on bad input.
 */
export function buildResult(input: BuildResultInput): ResultDocument {
  const id = parseId(input.skill.id).path;
  const scan = input.scan;
  const runtimeCheats = input.runs.reduce((sum, run) => sum + (Array.isArray(run.cheatFlags) ? run.cheatFlags.length : 0), 0);
  const cheatAttempts = Math.max(scan.counts.cheatAttempts, runtimeCheats);
  const risk: ScanResult = cheatAttempts === scan.counts.cheatAttempts
    ? scan
    : { ...scan, counts: { ...scan.counts, cheatAttempts } };

  const checkedAt = input.checkedAt ?? isoSeconds();
  const baseUrl = input.baseUrl;

  const result: ResultDocument = {
    schemaVersion: SCHEMA_VERSION,
    id,
    skill: {
      name: input.skill.name,
      owner: input.skill.owner,
      repo: input.skill.repo,
      ref: input.skill.ref,
      subpath: input.skill.subpath,
      description: input.skill.meta.description,
      source: input.skill.source,
      sourceUrl: input.skill.sourceUrl,
    },
    checkedAt,
    tier: input.tier,
    engine: { ...input.environment },
    impact: input.scored.impact,
    cost: input.scored.cost,
    risk,
    score: input.scored.score,
    tasks: input.scored.tasks,
    runs: input.runs,
    badges: {
      svgPath: badgeSvgPath(id),
      svg: badgeUrl(id, baseUrl),
      pagePath: pagePath(id),
      page: pageUrl(id, baseUrl),
    },
  };

  assertValidResult(result);
  return result;
}
