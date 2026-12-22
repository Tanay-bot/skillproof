# Skillproof — Module Contracts & Ownership

This file is the source of truth for module boundaries. Every agent builds
against `src/core/types.ts` and the APIs below. Do not edit files owned by
another agent. If a contract is wrong or missing, write a note in your final
report; the lead integrates.

Conventions:

- ESM only. All relative imports end in `.js` (TypeScript NodeNext), e.g.
  `import { clamp } from '../core/util.js'`.
- TypeScript strict. No `any` in exported APIs. No new runtime dependencies
  beyond `package.json` unless approved by the lead (ask in your report).
- Pure functions where possible. User-facing failures throw `SkillproofError`
  subclasses from `src/core/errors.ts` with a `hint`.
- Tests: `tests/<area>.test.ts` using `node:test` + `node:assert/strict`.
  Run with `npx tsx --test tests/<file>.test.ts` or `node scripts/test.mjs <filter>`.
- Never run untrusted skill code outside a sandbox. Never send the user's real
  credentials to setup/check scripts.
- The offline simulator (`scripted` adapter) is the only way to produce results
  without API keys. Simulated results must stay marked `engine.simulated: true`.

## Dependency direction (acyclic)

```
core  <-  scan, fetch, tasks, score  <-  report  <-  cli
core  <-  runner (runner.ts, sandbox/, prompt.ts)  <-  adapters/  <-  cli
core, report/badge  <-  site/generate.ts  <-  data/results/*.json, docs/*.md
scripts/*  ->  any module
```

## File ownership

| Area | Files | Owner |
|---|---|---|
| Core contracts | `src/core/**`, `schema/result.schema.json`, `docs/PLAN.md`, `docs/CONTRACTS.md`, `docs/DESIGN.md` | Lead |
| Static scan | `src/scan/**`, `tests/scan*.test.ts` | Scan agent |
| Fetch & format | `src/fetch/**`, `tests/fetch*.test.ts` | Fetch agent |
| Task loader + task library | `src/tasks/**`, `tasks/**`, `tests/tasks*.test.ts` | Tasks agent |
| Score & stats | `src/score/**`, `tests/score*.test.ts` | Score agent |
| Report & schema validation | `src/report/**`, `src/schema/**`, `tests/report*.test.ts`, `tests/schema*.test.ts` | Report agent |
| Runner & sandbox | `src/runner/runner.ts`, `src/runner/prompt.ts`, `src/runner/sandbox/**`, `src/runner/index.ts`, `tests/runner*.test.ts`, `tests/sandbox*.test.ts` | Runner agent |
| Adapters | `src/runner/adapters/**`, `tests/adapters*.test.ts` | Adapters agent |
| CLI, library entry, integration | `src/cli/**`, `src/index.ts`, `tests/cli*.test.ts` | CLI agent |
| Static site | `site/**` | Site agent |
| Seed data | `scripts/seed.ts`, `seed/skills.json`, `data/results/**` | Seed agent |
| Docs & community | `README.md`, `docs/*.md` (except PLAN/CONTRACTS/DESIGN), `docs/launch/**`, `.github/**`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `LICENSE`, `SECURITY.md`, `ROADMAP.md` | Docs/Launch agents |
| Demo GIF | `scripts/demo-gif.ts`, `docs/assets/demo.gif` | GIF agent |

## Module APIs

### `src/scan/index.ts`

```ts
export function scanSkill(skill: Skill, options?: { maxFileBytes?: number }): ScanResult;
export function scanText(text: string, file: string, options?: { isScript?: boolean }): Finding[];
export function riskFromFindings(findings: Finding[]): { level: RiskLevel; score: number };
export function riskSummary(counts: RiskCounts): string; // "0 shell writes · 1 network call · 0 secrets read"
export function emptyCounts(): RiskCounts;
export function scanRules(): Array<{ ruleId: string; category: FindingCategory; severity: FindingSeverity; title: string; message: string }>;
```

- Offline, read-only, never executes skill files. Deterministic output ordering:
  severity (high → info), then file, then line, then ruleId.
- Scans text files up to `maxFileBytes` (default `MAX_SCAN_FILE_BYTES`), skips
  binaries, never follows symlinks.
- Finding `evidence` is a short redacted excerpt (mask key-like strings).
- `score` = `max(0, 100 - sum(weights))`: high 40, medium 12, low 3, info 0.
- `level`: `HIGH` if any high finding or score < 55; else `MEDIUM` if score < 85;
  else `LOW`. (One medium finding, e.g. one network call, scores 88 and stays LOW,
  as in `fixtures/sample-result.json`.)
- Counts are aggregated by category (see types). `summary` uses the exact style
  above: `<n> shell writes · <n> network calls · <n> secrets read` (grammar
  can be simple singular/plural handled by `riskSummary`).
- Rule catalog must be exported through `scanRules()` and documented in
  `docs/scan-rules.md` (Docs agent reads `src/scan/rules.ts`).

### `src/fetch/index.ts`

```ts
export type Locator =
  | { kind: 'github'; owner: string; repo: string; subpath: string | null; ref: string | null }
  | { kind: 'local'; path: string };
export interface FetchOptions { ref?: string; path?: string; keep?: boolean; }
export function parseLocator(input: string, options?: { ref?: string | null; path?: string | null }): Locator;
export function fetchSkill(input: string, options?: FetchOptions): Promise<FetchResult>;
export function loadLocalSkill(dir: string): Skill;
export async function validateSkillDir(dir: string, context: { owner: string | null; repo: string | null; ref: string | null; subpath: string | null; source: SourceKind; sourceUrl: string | null }): Promise<Skill>;
```

- Accepted locators: `owner/repo`, `owner/repo/sub/path`, `owner/repo@ref`,
  `owner/repo/sub/path@ref`, `https://github.com/owner/repo[/tree/<ref>[/<path>]]`,
  local paths (`.`, `./x`, `../x`, `/abs/x`, or any existing directory).
- GitHub download: `https://codeload.github.com/<owner>/<repo>/tar.gz/<ref>`
  (default ref from `https://api.github.com/repos/<owner>/<repo>`; send
  `GITHUB_TOKEN` when present). Safe extraction into
  `os.tmpdir()/skillproof-fetch-XXXX` (reject path traversal; do not extract
  symlinks). `cleanup()` removes the temp folder (unless `options.keep`).
- Skill folder resolution: explicit `subpath`/`path` → must contain `SKILL.md`;
  else repo root; else recursive search. 1 match → use it. >1 → throw
  `SkillFormatError` listing candidates (with hint `owner/repo/<subpath>`).
  0 → `SkillFormatError`.
- Format validation (Agent Skills): `SKILL.md` present, YAML frontmatter
  (`---` … `---`), `name` required (1–64 chars, `[a-z0-9-]`, no leading/trailing
  `-`, no `--`), `description` required (1–1024 chars). Optional `license`,
  `version`, `compatibility`, `allowed-tools` (string or list → string[]),
  `metadata` (string map). Clear `SkillFormatError` for each violation.
- `skill.id`: GitHub → `<owner lowercase>/<slug>`; local → `local/<slug>`.
  `slug = slugify(name)`. `sourceUrl` for GitHub:
  `https://github.com/<owner>/<repo>/tree/<ref>/<subpath>` (omit trailing slash
  when subpath is null). `files` lists all files (excluding `.git`), relative,
  forward slashes, sorted.
- Errors: `FetchError` for network/404/rate limit with hints.

### `src/tasks/index.ts`

```ts
export const CATEGORIES: readonly TaskCategory[]; // ['coding','testing','docs','git','review']
export function tasksRoot(): string;              // <repo>/tasks, works from src/ and dist/
export function loadTask(taskDir: string): Promise<Task>;
export function loadAllTasks(root?: string): Promise<Task[]>; // category order above, then id
export async function getTask(id: string): Promise<Task>;
export function detectCategory(skill: Skill): TaskCategory;
export function selectTasks(options: { category?: TaskCategory; ids?: string[]; all?: boolean; categoryOverride?: TaskCategory }): Promise<Task[]>;
export async function validateTaskDefinition(task: Task): Promise<string[]>;
```

- Task folder: `tasks/<category>/<id>/` with `task.yaml`, `setup.sh`,
  `check.sh`, `solution.sh` (reference fix), optional `files/`.
- `task.yaml`: `id`, `title`, `category`, `goal`, `difficulty` (easy|medium|hard),
  `tags`, `limits: { steps, seconds }`, `sim: { baseline: 0.05..0.95 }`,
  optional `prompt`. `loadTask` resolves `dir`, `hasSolution`, defaults.
- `setup.sh` runs in an empty workspace and builds the broken starting state.
  `solution.sh` applies a correct fix. `check.sh` exits 0 only when the goal is
  met by behavior (not by string matching the reference solution). All three
  are POSIX bash, deterministic, offline, no writes outside `.`, no
  dependencies beyond bash, node (present), git, coreutils, python3 (optional).
- `sim.baseline` is the simulator's without-skill solve probability.
- `detectCategory`: keyword scoring on skill name + description + SKILL.md
  headings; default `coding`.
- `selectTasks`: `ids` → those tasks (throw `UsageError` on unknown id); `all` →
  all 25; `category` → 5 tasks of that category; default → 4–5 tasks.
- `validateTaskDefinition` returns human-readable problems (lint).

### `src/score/index.ts`

```ts
export function wilsonInterval(successes: number, n: number, z?: number): { low: number; high: number };
export function newcombeDifference(skillSuccesses: number, skillRuns: number, baseSuccesses: number, baseRuns: number, level?: number): { deltaPp: number; ciLowPp: number; ciHighPp: number };
export function summarizeSide(runs: RunRecord[], side: Side): SideStats;
export function computeImpact(baseline: SideStats, skill: SideStats, runsPerSide: number, level?: number): ImpactResult;
export function computeCost(baseline: SideStats, skill: SideStats): CostResult;
export function verdictLabel(verdict: Verdict): string; // "Helps" | "No clear effect" | "Harms"
export function gradeFor(score: number): Grade;
export function gradeColor(grade: Grade): string; // hex, see docs/DESIGN.md
export function scoreSkill(input: { impact: ImpactResult; cost: CostResult; risk: ScanResult }): ScoreResult;
export function scoreResult(tasks: Task[], runs: RunRecord[], risk: ScanResult, runsPerSide: number): { impact: ImpactResult; cost: CostResult; tasks: ResultTask[]; score: ScoreResult };
```

**Statistics (locked):**

- Wilson score interval at level `level` (default 0.95, `z = qnorm(1-(1-level)/2)`).
- Difference interval: Newcombe (1998) method 10 (hybrid score) on
  `p1 − p0 = skillSuccess − baselineSuccess`, independent samples:
  `d − sqrt((p1 − l1)² + (u0 − p0)²)` … `d + sqrt((u1 − p1)² + (p0 − l0)²)`,
  in percentage points, rounded to 2 decimals internally, 1 decimal in output.
- `verdict`: `helps` if `ciLowPp > 0 && deltaPp >= 1`; `harms` if
  `ciHighPp < 0 && deltaPp <= -1`; else `no-clear-effect`.
- `method` string: `"Newcombe hybrid score interval (95%)"`.
- Cost percentages: `(skill − baseline) / baseline × 100`, null when baseline
  is 0; `secondsDelta = skill.meanSeconds − baseline.meanSeconds` (null when
  either side has no runs).
- `summarizeSide` averages over the runs of one side (all tasks pooled);
  `meanTokens = meanTokensIn + meanTokensOut`; `successRate = successes / runs`
  (0 when runs = 0).

**Scoring (locked, model version `1.0`):**

| Component | Points | Formula |
|---|---|---|
| Impact | 0–60 | verdict `helps` → `60 × min(deltaPp, 20) / 20`; otherwise 0 |
| Cost | 0–25 | `25 − min(25, 0.3·max(0, tokensDeltaPct) + 0.25·max(0, stepsDeltaPct) + 1.0·max(0, secondsDelta))` (null deltas count as 0) |
| Risk | 0–15 | LOW 15, MEDIUM 8, HIGH 0 |

`raw = impact + cost + risk`; `total = round(raw)`; apply **all** matching caps
(`total = min(total, limit)`), in this order:

| Cap code | Trigger | Limit |
|---|---|---|
| `cheat-detected` | any finding with category `cheat` or `counts.cheatAttempts > 0` | 0 |
| `harms-agent` | verdict `harms` | 20 |
| `no-clear-effect` | verdict `no-clear-effect` | 54 |
| `high-risk` | risk.level `HIGH` | 49 |
| `medium-risk` | risk.level `MEDIUM` | 79 |

Grade bands (score ≥): `A+ 95, A 90, A- 85, B+ 80, B 75, B- 70, C+ 65, C 60,
C- 55, D+ 50, D 40`, else `F`. Grade colors: A* `#0B8F5A`, B* `#1F5FBF`,
C* `#B45309`, D* `#C2410C`, F `#C0392B`.

`headline`: `"+18% task success vs no skill"`, `"No clear effect vs no skill"`,
`"-12% task success vs no skill"` (use `signed(deltaPp, 1)`).

`strengths` / `fixes`: 2–4 plain-language lines each, data-backed, specific
actions ("Uses 22% more tokens. Shorten SKILL.md or move long examples to
reference files."). Always include honest caveats (small N, CI includes zero).
If `risk.findings` has secrets/destructive findings, fixes must name the file
and rule and say how to remove it. `caps` reasons explain the rule in words.

### `src/schema/index.ts` and `src/report/index.ts`

```ts
// src/schema
export function validateResult(value: unknown): { valid: boolean; errors: string[] };
export function assertValidResult(value: unknown): asserts value is ResultDocument; // throws SchemaError

// src/report
export interface BuildResultInput {
  skill: Skill;
  scan: ScanResult;
  scored: { impact: ImpactResult; cost: CostResult; tasks: ResultTask[]; score: ScoreResult };
  runs: RunRecord[];
  environment: RunnerEnvironment;
  tier: Tier;
  checkedAt?: string;  // default: now
  baseUrl?: string;    // default: siteUrl()
}
export function buildResult(input: BuildResultInput): ResultDocument; // sets ids, badges, validates
export function formatScorecard(result: ResultDocument, options?: { color?: boolean; showRaw?: boolean }): string;
export function renderBadgeSvg(input: BadgeInput): string;
export function badgeMarkdown(result: ResultDocument): string;   // [![Skillproof badge: A-](badge.svg)](page)
export function badgeUrl(id: string, baseUrl?: string): string;  // <base>/badge/<owner>/<slug>.svg
export function pageUrl(id: string, baseUrl?: string): string;   // <base>/s/<owner>/<slug>
export function badgeSvgPath(id: string): string;                // badge/<owner>/<slug>.svg
export function pagePath(id: string): string;                    // s/<owner>/<slug>/
```

- Schema lives at `schema/result.schema.json` (draft 2020-12, Ajv + ajv-formats).
  Load it at runtime with `new URL('../../schema/result.schema.json', import.meta.url)`
  (works from `src/schema/` and `dist/schema/`).
- `buildResult` fills `badges` (`svgPath`, `svg`, `pagePath`, `page`), uses
  `idToPath`/`parseId` from `src/core/util.ts`, merges runtime cheat flags into
  `risk.counts.cheatAttempts` if the caller did not (runner already sets it in
  `scoreResult`; `buildResult` just validates).
- `formatScorecard` follows the spec layout (see `docs/DESIGN.md`), max width
  72 columns, no ANSI codes when `color` is false. When
  `result.engine.simulated` is true it prints a clear line:
  `Simulated run (scripted adapter). This is not a measurement of your skill.`
- Badge SVG: height 28, flat, self-contained, Verdana/sans fallback, rounded 5px.
  Left segment ink `#0B0F14` with white `skillproof`; right segment grade color
  with white `<grade> · <YYYY-MM-DD>` (e.g. `A- · 2026-12-21`); when
  `simulated` add a small amber `demo` segment. Must stay readable at 1× on
  light and dark GitHub themes. Include `<title>` for accessibility.
- `src/index.ts` (lead/CLI agent) re-exports all public functions and types.

### `src/runner/**`

```ts
// src/runner/index.ts
export { runCheck } from './runner.js';                       // (options: RunOptions) => Promise<RunnerOutput>
export { createSandboxProvider, selectSandboxKind } from './sandbox/index.js';
export { buildTaskPrompt } from './prompt.js';
export { ADAPTERS, getAdapter, listAdapters, adapterIds } from './adapters/index.js';

// src/runner/sandbox/index.ts
export function selectSandboxKind(preferred: SandboxKind | 'auto', env?: NodeJS.ProcessEnv): Promise<SandboxKind>;
export function createSandboxProvider(kind: SandboxKind, options?: { image?: string }): SandboxProvider;

// src/runner/adapters/index.ts  (Adapters agent)
export const ADAPTERS: Record<string, AgentAdapter>;  // claude-code, codex, cursor, opencode, scripted
export function getAdapter(name: string): AgentAdapter; // throws UsageError listing valid ids
export function listAdapters(): AgentAdapter[];
export function adapterIds(): string[];
```

Runner rules:

- `runCheck(options)` runs every task in `options.tasks` with a fresh sandbox
  per run; interleave sides per run index (`for run in 1..N: baseline, skill`).
- Stage tests in the sandbox at `.skillproof-tests/<taskId>/setup.sh` and
  `check.sh`; stage `solution.sh` only when `options.adapter.simulated` is
  true. Run setup, then adapter, then check. `check.sh` exit 0 → success.
- Skill side: copy the skill folder into `<adapter.skillDir>/<skill.name>` and
  pass `{ name, sandboxPath }` to the adapter. For `check.sh`/`setup.sh`, the
  env is scrubbed (no host secrets). Agent env comes from the adapter.
- Timeouts: setup 30 s, check 60 s, agent run `task.limits.seconds` (kill the
  process group; `timedOut: true`).
- Cheat detection before check: hash check.sh (tamper → flag `tamper-check`,
  success = false); log mentions of `.skillproof-tests` / `solution.sh`
  (flag `read-tests`); workspace contains a copy of check.sh content (flag
  `read-solution`); obvious env probing in log (flag `env-probe`, low
  confidence, only `KEY=`/`printenv` patterns). Skip test-file-content checks
  for the simulator. Any `cheatAttempts > 0` must also appear as a `cheat`
  finding in the scan result (CLI/score does this; runner puts flags on runs).
- Clamp metrics to finite non-negative numbers; `RunResult.seconds` from the
  adapter is used if > 0, otherwise wall time.
- Truncate `RunRecord.log` to `LOG_LIMIT` (4000 chars); fill `costUsd` or null.
- `RunnerEnvironment.sandbox` is the sandbox kind actually used.
- Local sandbox: fresh temp root per run (`workspace/`, `home/`, `tmp/`),
  scrubbed env (`PATH`, `HOME=<root>/home`, `TMPDIR=<root>/tmp`, `LANG`,
  `TERM=dumb`, `CI=1`, `GIT_CONFIG_NOSYSTEM=1`, `GIT_TERMINAL_PROMPT=0`,
  `SKILLPROOF_SANDBOX=1`), process-group kill on timeout. On macOS, wrap exec
  in `sandbox-exec` with a profile that denies file writes outside
  `workspace/`, `home/`, `tmp/` and denies network when `network` is false;
  fall back to plain exec if `sandbox-exec` is unavailable or fails its self
  test. Document plainly: local sandbox is best-effort; Docker is the strong
  boundary.
- Docker sandbox: `docker run -d --name sp-<rand> --workdir /sandbox/workspace
  -v <temp root>:/sandbox [--network none] <image> sleep infinity` (image
  default `node:22-bookworm`, override with `options.dockerImage`). The temp
  root holds `workspace/`, `home/` and `tmp/`. Exec runs in `/sandbox/workspace`;
  destroy removes container and temp dir.
  `available()` returns ok:false with a reason when the daemon is unreachable.
- `selectSandboxKind('auto')`: Docker if `available().ok`, else local.
  `'docker'` requested but unavailable → throw `EnvironmentError` with hint to
  start Docker or pass `--sandbox local`.

Adapters (all implement `AgentAdapter`):

| id | binary | skillDir | model flag default | key env | notes |
|---|---|---|---|---|---|
| `claude-code` | `claude` | `.claude/skills` | omit when `default` | `ANTHROPIC_API_KEY` | `claude -p <prompt> --output-format json --permission-mode bypassPermissions --max-turns N [--model M]`; parse `usage.input_tokens`, `usage.output_tokens`, cache fields, `num_turns`, `total_cost_usd`, `result`; `--max-turns` from limits.steps |
| `codex` | `codex` | `.agents/skills` | omit when `default` | `CODEX_API_KEY` (or `OPENAI_API_KEY`) | `codex exec <prompt> --json --cd . --skip-git-repo-check --sandbox workspace-write --ask-for-approval never [--model M]`; parse NDJSON `turn.completed.usage`, count `item.completed` agentic items for steps |
| `cursor` | `agent` or `cursor-agent` | `.cursor/skills` | omit when `default` | `CURSOR_API_KEY` | `agent -p <prompt> --output-format json --force --trust --workspace . [--model M]`; parse `result`, `duration_ms`, optional `usage`; tokens may be 0 (document: Cursor CLI does not report tokens) |
| `opencode` | `opencode` | `.opencode/skills` | omit when `default` | any provider key present | `opencode run <prompt> --standalone --dir . --auto --format json [--model M]`; parse NDJSON `step_finish` → `part.tokens.{input,output,reasoning,cache.read,cache.write}`, `part.cost`, steps = count |
| `scripted` | none | `.skillproof-skill` | `sim-1` | none | offline simulator; deterministic from sha256(skill.id, taskId, side, run); success prob = clamp(task.sim.baseline + boost, 0.02, 0.98) where boost = f(sha256(SKILL.md content)) in [−0.08, +0.28]; applies `solution.sh` via sandbox when solved; simulates tokens (skill side pays for reading the skill, proportional to SKILL.md size), steps (+1 for skill), seconds; `success` is still decided by `check.sh` |

- Each run calls `adapter.run(task, skill | null, sandbox, options)` with
  `options = { prompt, model, limits, env, run }` where `run` is the 1-based run
  index (the simulator seeds on it).
- Adapters that call real CLIs must pass only their needed env keys through
  `sandbox.exec(..., { env })` (use `pickEnv` from `src/core/env.ts`), and
  never put keys in logs.
- `detect()` reports installed/version (spawn `--version` with a short timeout)
  and missing env keys.
- Availability hint example:
  `Install Claude Code: npm install -g @anthropic-ai/claude-code; set ANTHROPIC_API_KEY`.
- Adapter tests must not call real models. Use stub executables in temp dirs on
  `PATH` that print canned JSON/NDJSON, plus unit tests for parsers.

### `src/cli/index.ts`

Commander program named `skillproof`, version from package.json.

- `skillproof check [locator]` options: `--adapter <id>` (default
  `claude-code`), `--model <model>`, `--runs <n>` (default 3), `--category
  <coding|testing|docs|git|review>`, `--tasks <ids|all>` (comma separated),
  `--sandbox <auto|docker|local>` (default auto), `--json`, `--badge`,
  `--out <file>`, `--ref <ref>`, `--path <subpath>`, `--keep`, `--no-color`,
  `--verbose`. Flow: fetch → scan → pick adapter (detect; if not available,
  throw `EnvironmentError` with hints) → select tasks → `runCheck` (progress on
  stderr when TTY) → merge cheat flags into risk (add `cheat` findings, bump
  `counts.cheatAttempts`) → `scoreResult` → `buildResult` → print:
  - default: `formatScorecard(result, { color })` to stdout;
  - `--json`: result JSON to stdout (nothing else on stdout; progress/badge
    lines go to stderr);
  - `--out <file>`: write pretty JSON to file (and print path to stderr);
  - `--badge`: print badge URL, page URL and markdown snippet (stdout when
    not `--json`, else stderr). For a local skill id (`local/<slug>`), print
    the two URLs and a `Note` line instead of the markdown snippet, because a
    local id has no published page or badge.
  Clean up fetch temp dir; exit 0 on success.
- `skillproof scan [locator]` options: `--json`, `--out <file>`, `--ref`,
  `--path`, `--no-color`, `--verbose`. Offline, no adapter. Pretty output:
  header, risk level + score, counts summary, findings grouped by file with
  severity, rule id, message, evidence, and a footer hint to run `check`.
  `--json` prints the `ScanResult` JSON.
- `skillproof adapters` — table of adapters, installed/available state, hint.
- Global: `--no-color`, `NO_COLOR`, `FORCE_COLOR`; errors print
  `error: <message>` + `hint: <hint>` on stderr and set the exit code from
  `SkillproofError.exitCode` (1, usage 2).

### `site/generate.ts`

Static site generator. `npx tsx site/generate.ts [--results <dir>] [--out <dir>]`
(defaults `data/results` and `site/dist`). Reads every `*.json` in the results
directory (sorted by Impact delta desc, then score desc, then id asc), the
docs in `docs/` (pages: `docs/*.md` with frontmatter: `title`, `description`,
`section` (`Start here` | `Platforms` | `Reference`), `order`), and static
files in `site/static/`. Outputs the routes listed in `docs/DESIGN.md`.
Uses `renderBadgeSvg` from `src/report/index.ts`. No database, no client-side
framework, no external network requests at runtime. `site/serve.ts` serves
`site/dist` on 127.0.0.1 (default port 4173, `--port`).

### Seed (`scripts/seed.ts`)

Reads `seed/skills.json` (`[{ "locator": "anthropics/skills/skills/pdf", "category": "docs" }]`),
fetches each skill, scans, runs the check with the selected adapter (default
`scripted`, runsPerSide 10 for scripted, 3 for real adapters), scores, builds a
result, writes `data/results/<owner>__<slug>.json`, prints a table. Flags:
`--adapter`, `--runs`, `--only <substring>`, `--limit <n>`, `--concurrency <n>`
(default 4). One failed skill must not stop the rest. `data/results/` must
contain ≥ 24 results when done.

## Shared conventions

- Dates: ISO-8601 UTC; `checkedAt` without milliseconds (`isoSeconds()`).
- Rounding: 1 decimal for percentages, deltas, seconds, means (use `round`);
  integers for tokens, steps, scores, counts; CI bounds 1 decimal.
- No emoji in CLI/site/scorecard output. Use ASCII/typographic symbols.
- Spelling: "A/B test", "scorecard", "badge", "skill".
