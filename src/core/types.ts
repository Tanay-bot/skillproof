/**
 * Skillproof — shared contracts.
 *
 * Every module in the project builds against the types in this file.
 * The published result format is defined by `schema/result.schema.json`.
 * Do not change these types without updating the schema and docs/CONTRACTS.md.
 */

/* ------------------------------------------------------------------ */
/* Basics                                                              */
/* ------------------------------------------------------------------ */

export type SourceKind = 'github' | 'local';
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type FindingSeverity = 'info' | 'low' | 'medium' | 'high';
export type FindingCategory =
  | 'shell'
  | 'network'
  | 'file-write'
  | 'secrets'
  | 'prompt-injection'
  | 'obfuscation'
  | 'destructive'
  | 'cheat'
  | 'hygiene';

export type TaskCategory = 'coding' | 'testing' | 'docs' | 'git' | 'review';
export type Side = 'baseline' | 'skill';
export type Verdict = 'helps' | 'no-clear-effect' | 'harms';
export type Tier = 'quick' | 'certified';
export type SandboxKind = 'docker' | 'local';
export type Grade = 'A+' | 'A' | 'A-' | 'B+' | 'B' | 'B-' | 'C+' | 'C' | 'C-' | 'D+' | 'D' | 'F';

export const SCHEMA_VERSION = '1.0' as const;
export const SCORE_MODEL_VERSION = '1.0' as const;
export const TASK_SET_VERSION = '0.1.0' as const;
/** Default public site URL for badges, result pages and JSON. Override with SKILLPROOF_SITE_URL. */
export const SITE_URL = 'https://tanay-bot.github.io/skillproof';

/* ------------------------------------------------------------------ */
/* Skills and fetching                                                 */
/* ------------------------------------------------------------------ */

export interface SkillFile {
  /** Path relative to the skill directory. Always forward slashes. */
  path: string;
  size: number;
  kind: 'text' | 'binary' | 'symlink' | 'other';
  executable: boolean;
}

export interface SkillMeta {
  name: string;
  description: string;
  license?: string;
  version?: string;
  compatibility?: string;
  allowedTools?: string[];
  metadata?: Record<string, string>;
}

export interface Skill {
  /** Name from SKILL.md frontmatter. */
  name: string;
  /** URL-safe slug derived from the name. */
  slug: string;
  /** Stable id: `owner/slug` for GitHub skills, `local/slug` for local folders. */
  id: string;
  owner: string | null;
  repo: string | null;
  ref: string | null;
  subpath: string | null;
  source: SourceKind;
  /** Canonical link to the skill folder on GitHub, when known. */
  sourceUrl: string | null;
  /** Absolute path of the directory that contains SKILL.md. */
  dir: string;
  meta: SkillMeta;
  files: SkillFile[];
  skillMd: string;
  fetchedAt: string;
}

export interface FetchResult {
  skill: Skill;
  /** Removes temporary download folders. Safe to call more than once. */
  cleanup: () => Promise<void>;
}

/* ------------------------------------------------------------------ */
/* Static scan                                                         */
/* ------------------------------------------------------------------ */

export interface Finding {
  ruleId: string;
  category: FindingCategory;
  severity: FindingSeverity;
  title: string;
  message: string;
  /** Path relative to the skill directory. */
  file: string;
  line: number | null;
  /** Short redacted snippet, never a full secret. */
  evidence: string | null;
}

export interface RiskCounts {
  shellCommands: number;
  shellWrites: number;
  networkCalls: number;
  secretsReads: number;
  fileWrites: number;
  promptInjection: number;
  obfuscation: number;
  cheatAttempts: number;
}

export interface ScanResult {
  level: RiskLevel;
  /** 0–100, where 100 is clean. */
  score: number;
  findings: Finding[];
  counts: RiskCounts;
  filesScanned: number;
  bytesScanned: number;
  scannedAt: string;
  /** Example: "0 shell writes · 1 network call · 0 secrets read". */
  summary: string;
}

/* ------------------------------------------------------------------ */
/* Tasks                                                               */
/* ------------------------------------------------------------------ */

export interface TaskLimits {
  steps: number;
  seconds: number;
}

export interface TaskSim {
  /** Baseline solve probability for the offline simulator (0–1]. */
  baseline: number;
}

/** Raw task.yaml on disk. `setup`, `check` and `solution` are file names in the task folder. */
export interface TaskDefinition {
  id: string;
  title: string;
  category: TaskCategory;
  goal: string;
  difficulty?: 'easy' | 'medium' | 'hard';
  tags?: string[];
  limits: TaskLimits;
  sim?: TaskSim;
  prompt?: string;
}

export interface Task extends TaskDefinition {
  difficulty: 'easy' | 'medium' | 'hard';
  tags: string[];
  sim: TaskSim;
  /** Absolute path of the task folder. */
  dir: string;
  hasSolution: boolean;
}

/* ------------------------------------------------------------------ */
/* Sandbox and runner                                                  */
/* ------------------------------------------------------------------ */

export interface ExecOptions {
  /** Working directory relative to the sandbox workspace. Defaults to ".". */
  cwd?: string;
  /** Extra environment variables. Merged on top of the scrubbed sandbox env. */
  env?: Record<string, string>;
  timeoutMs?: number;
}

export interface ExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
}

export interface Sandbox {
  readonly kind: SandboxKind;
  /** Absolute host path of the workspace directory. */
  readonly workdir: string;
  readonly networkEnabled: boolean;
  exec(command: string, options?: ExecOptions): Promise<ExecResult>;
  readFile(relPath: string): Promise<string>;
  writeFile(relPath: string, content: string | Buffer): Promise<void>;
  copyIn(srcAbsPath: string, destRelPath: string): Promise<void>;
  exists(relPath: string): Promise<boolean>;
  listFiles(relDir?: string): Promise<string[]>;
  destroy(): Promise<void>;
}

export interface SandboxCreateOptions {
  task: Task;
  /** True when the agent needs the network to reach its model API. */
  network: boolean;
  image?: string;
}

export interface SandboxProvider {
  readonly kind: SandboxKind;
  /** Checks whether this provider can run on this machine. */
  available(): Promise<{ ok: boolean; reason?: string }>;
  create(options: SandboxCreateOptions): Promise<Sandbox>;
}

export interface CheatFlag {
  kind: 'read-tests' | 'tamper-check' | 'read-solution' | 'env-probe' | 'other';
  detail: string;
}

/** Result of one side of one task, as returned by an agent adapter. */
export interface RunResult {
  success: boolean;
  tokensIn: number;
  tokensOut: number;
  steps: number;
  seconds: number;
  log: string;
  costUsd?: number;
  model?: string;
  timedOut?: boolean;
  error?: string;
}

export interface InstalledSkill {
  name: string;
  /** Path of the skill folder inside the sandbox, relative to the workspace. */
  sandboxPath: string;
}

export interface AdapterOptions {
  prompt: string;
  /** "default" means: do not pass a model flag; let the CLI pick. */
  model: string;
  limits: TaskLimits;
  /** Host environment. Adapters forward only the keys their CLI needs. */
  env: NodeJS.ProcessEnv;
  /** 1-based run index for this task and side. The simulator seeds on it. */
  run: number;
}

export interface AdapterAvailability {
  available: boolean;
  installed: boolean;
  version?: string;
  /** Missing binaries or environment variables, with hints. */
  missing: string[];
  hint?: string;
}

export interface AgentAdapter {
  name: string;
  label: string;
  /** Directory under the workspace where the skill is installed, e.g. ".claude/skills". */
  skillDir: string;
  defaultModel: string;
  /** Host environment variables the adapter needs from the user. */
  requiredEnv: string[];
  /** True for the offline simulator. Never present simulated results as real measurements. */
  simulated: boolean;
  detect(): Promise<AdapterAvailability>;
  run(
    task: Task,
    skill: InstalledSkill | null,
    sandbox: Sandbox,
    options: AdapterOptions,
  ): Promise<RunResult>;
}

export interface RunRecord {
  taskId: string;
  side: Side;
  /** 1-based run index for this task and side. Adapters receive it in AdapterOptions.run. */
  run: number;
  success: boolean;
  tokensIn: number;
  tokensOut: number;
  steps: number;
  seconds: number;
  costUsd: number | null;
  timedOut: boolean;
  cheatFlags: CheatFlag[];
  /** Truncated log (max 4000 characters). */
  log: string;
  error: string | null;
}

export interface RunnerEnvironment {
  adapter: string;
  adapterLabel: string;
  model: string;
  runsPerSide: number;
  sandbox: SandboxKind;
  network: boolean;
  taskSetVersion: string;
  simulated: boolean;
}

export interface ProgressEvent {
  type: 'sandbox' | 'setup' | 'run-start' | 'run-end' | 'check' | 'task-done';
  taskId?: string;
  side?: Side;
  run?: number;
  success?: boolean;
  message?: string;
}

export interface RunOptions {
  /** The skill under test. Copied into the sandbox for the "skill" side only. */
  skill: Skill;
  tasks: Task[];
  runsPerSide: number;
  adapter: AgentAdapter;
  model?: string;
  sandbox: SandboxKind | 'auto';
  /** Defaults to true for real adapters and false for the simulator. */
  network?: boolean;
  keepSandboxes?: boolean;
  dockerImage?: string;
  env?: NodeJS.ProcessEnv;
  onProgress?: (event: ProgressEvent) => void;
}

export interface RunnerOutput {
  runs: RunRecord[];
  tasks: Task[];
  environment: RunnerEnvironment;
  startedAt: string;
  finishedAt: string;
}

/* ------------------------------------------------------------------ */
/* Statistics and scoring                                              */
/* ------------------------------------------------------------------ */

export interface SideStats {
  runs: number;
  successes: number;
  /** 0–1. */
  successRate: number;
  meanTokensIn: number;
  meanTokensOut: number;
  meanTokens: number;
  meanSteps: number;
  meanSeconds: number;
}

export interface ImpactResult {
  /** 0–1. */
  baselineSuccess: number;
  /** 0–1. */
  skillSuccess: number;
  /** skillSuccess − baselineSuccess, in percentage points. */
  deltaPp: number;
  /** Lower bound of the confidence interval on the difference, in percentage points. */
  ciLowPp: number;
  /** Upper bound of the confidence interval on the difference, in percentage points. */
  ciHighPp: number;
  /** 0.95 for a 95% interval. */
  ciLevel: number;
  verdict: Verdict;
  runsPerSide: number;
  totalRuns: number;
  /** Name of the interval method, e.g. "Newcombe hybrid score (method 10)". */
  method: string;
}

export interface CostMeans {
  meanTokensIn: number;
  meanTokensOut: number;
  meanTokens: number;
  meanSteps: number;
  meanSeconds: number;
}

export interface CostResult {
  baseline: CostMeans;
  skill: CostMeans;
  /** Percent change in mean tokens. Null when the baseline is zero. */
  tokensDeltaPct: number | null;
  /** Percent change in mean steps. Null when the baseline is zero. */
  stepsDeltaPct: number | null;
  /** skill.meanSeconds − baseline.meanSeconds. Null when either side has no timed runs. */
  secondsDelta: number | null;
}

export type ScoreCapCode = 'cheat-detected' | 'harms-agent' | 'no-clear-effect' | 'high-risk' | 'medium-risk';

export interface ScoreCap {
  code: ScoreCapCode;
  /** The score can not be higher than this value. */
  limit: number;
  reason: string;
}

export interface ScoreComponents {
  /** 0–60. */
  impact: number;
  /** 0–25. */
  cost: number;
  /** 0–15. */
  risk: number;
}

export interface ScoreResult {
  total: number;
  grade: Grade;
  components: ScoreComponents;
  caps: ScoreCap[];
  verdict: Verdict;
  headline: string;
  strengths: string[];
  fixes: string[];
  modelVersion: string;
}

/* ------------------------------------------------------------------ */
/* Result document (published JSON, schema 1.0)                        */
/* ------------------------------------------------------------------ */

export interface ResultTask {
  id: string;
  title: string;
  category: TaskCategory;
  goal: string;
  baseline: SideStats;
  skill: SideStats;
  deltaPp: number;
}

export interface ResultDocument {
  schemaVersion: typeof SCHEMA_VERSION;
  /** `owner/slug` or `local/slug`. */
  id: string;
  skill: {
    name: string;
    owner: string | null;
    repo: string | null;
    ref: string | null;
    subpath: string | null;
    description: string;
    source: SourceKind;
    sourceUrl: string | null;
  };
  /** ISO-8601 timestamp. */
  checkedAt: string;
  tier: Tier;
  engine: RunnerEnvironment;
  impact: ImpactResult;
  cost: CostResult;
  risk: ScanResult;
  score: ScoreResult;
  tasks: ResultTask[];
  runs: RunRecord[];
  badges: {
    /** Site-relative path of the SVG, e.g. "badge/anthropics/pdf.svg". */
    svgPath: string;
    svg: string;
    pagePath: string;
    page: string;
  };
}

export interface BadgeInput {
  grade: Grade;
  score?: number;
  /** ISO date or YYYY-MM-DD. */
  date: string;
  /** Show the "demo" marker for simulated results. */
  simulated?: boolean;
}
