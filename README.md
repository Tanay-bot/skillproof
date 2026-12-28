<h1 align="center">skillproof</h1>

<p align="center"><strong>A test suite and trust badge for AI agent skills.</strong></p>

<p align="center">
  <img src="https://tanay-bot.github.io/skillproof/assets/demo.gif" alt="30-second demo: run npx @tanay-bot/skillproof check on a skill, read the scorecard, and put the badge in a README" width="880">
</p>

```sh
npx @tanay-bot/skillproof check owner/skill
```

<p align="center"><strong>v0.1.1 is on npm:</strong> <a href="https://www.npmjs.com/package/@tanay-bot/skillproof"><code>@tanay-bot/skillproof</code></a>. No install needed; to run from source, see <a href="https://tanay-bot.github.io/skillproof/docs/quickstart/">Quickstart</a>.</p>

<p align="center">
  <a href="https://tanay-bot.github.io/skillproof/">Live site</a> ·
  <a href="https://tanay-bot.github.io/skillproof/docs/quickstart/">Quickstart</a> ·
  <a href="https://tanay-bot.github.io/skillproof/docs/how-it-works/">How it works</a> ·
  <a href="https://tanay-bot.github.io/skillproof/docs/scoring/">Scoring</a> ·
  <a href="https://tanay-bot.github.io/skillproof/docs/scan-rules/">Scan rules</a> ·
  <a href="https://github.com/Tanay-bot/skillproof/blob/main/ROADMAP.md">Roadmap</a> ·
  <a href="https://github.com/Tanay-bot/skillproof/blob/main/docs/launch/README.md">Launch kit</a>
</p>

---

Every skill README says some version of *"this makes your agent better at X"*.
Skillproof turns that sentence into a measurement.

It runs an **A/B test on the agent itself**: the same real tasks, the same model,
the same limits, with and without the skill. It repeats the runs, reports the
difference with honest error bars, scans every file for risk without running it,
and gives you one score, one grade, and a badge you can paste into your README.

The full scorecard links to the task breakdown and every raw run, so anyone can
recompute the result.

## The scorecard

```text
  SKILLPROOF   vercel-labs/web-design-guidelines
  ──────────────────────────────────────────────────────────────────────
  Impact    +22% task success   95% CI [+3.3, +38.7]   100 runs
  Cost      +16.9% tokens · +14% steps · +1.3s/task
  Risk      LOW   0 shell writes · 1 network call · 0 secrets read
  ──────────────────────────────────────────────────────────────────────
  Score     90 / 100   Grade A
  Verified  2026-12-22
  Badge
    https://tanay-bot.github.io/skillproof/badge/vercel-labs/web-design-guidelines.svg
  Compare
    https://tanay-bot.github.io/skillproof/s/vercel-labs/web-design-guidelines
  ──────────────────────────────────────────────────────────────────────
  Breakdown Impact 60/60 · Cost 15.1/25 · Risk 15/15

  What to fix
  - Review the static scan: 1 finding in SKILL.md, starting with NET-001
    in SKILL.md:39 (Network call). Remove any capability the skill does
    not need.
  - Uses 16.9% more tokens. Shorten SKILL.md or move long examples into
    reference files that load only when needed.
```

Three readings, then one score:

| Part | Question it answers | Example |
|---|---|---|
| **Impact** | Does the agent do better with it? | `+22% task success, 95% CI [+3.3, +38.7], 100 runs` |
| **Cost** | What does that gain take? | `+16.9% tokens, +14% steps, +1.3s per task` |
| **Risk** | What can it do to my machine and data? | `Static scan: 1 network call, 0 shell writes, 0 secrets read. Risk: LOW` |

Rules for the **Skillproof Score** (0–100) and grade:

- A skill with no measured impact cannot score high, however clean it is.
- A skill with a HIGH risk flag is capped, however effective it is.
- A skill that harms the agent cannot pass.
- The raw numbers are always shown. The score never hides the data.
- If the 95% interval includes zero, the result is **"no clear effect"**. We say so.

The full model, formulas and caps are in [docs/scoring.md](https://tanay-bot.github.io/skillproof/docs/scoring/) and
in code at [`src/score/`](https://github.com/Tanay-bot/skillproof/tree/main/src/score).

## Why A/B tests and not a rubric

Most grading today is a person or a model reading the markdown and scoring style.
That cannot answer the user's real question: *does my agent do better with this?*

An A/B test measures the outcome, not the wording. It catches the two failures
rubrics miss:

- **Placebo skills**: a long, well-written file that changes nothing. A rubric
  scores it high; the delta is zero.
- **Active harm**: a skill that looks clean but makes the agent slower, costlier
  or wrong. A rubric cannot see it. A baseline run can.

Model-based grading still has a place for open-ended answers. Skillproof uses it
as a helper, never as the only judge.

## What a check does

1. **Fetch.** Pulls the skill from GitHub (`owner/repo[/path]`) or reads a local
   folder. Validates the Agent Skills format (`SKILL.md` with `name` and
   `description` frontmatter).
2. **Static scan.** Reads every file without running it: shell access, network
   calls, file writes, secret reads, prompt-injection patterns, obfuscated code.
   Marks the risk level. Works offline with no API key.
3. **Pick tasks.** Chooses tasks that match the skill's purpose from a bundled
   set of 25 automated tasks (5 each for coding, testing, docs, git and review).
4. **Run the A/B.** Runs each task without the skill and with the skill, N times
   per side (default 3; 10 for a tighter estimate). Every run gets a fresh
   sandbox. Success is decided by the task's `check.sh`, never by the agent's
   own claim.
5. **Score.** Compares success, tokens, steps and time. Computes the delta and a
   Newcombe/Wilson confidence interval. Applies the risk cap.
6. **Report.** Prints the scorecard. Offers a JSON result, a badge URL and a
   result page. Publishing a row to the leaderboard is a separate, explicit step.

## Commands

```sh
# Full A/B check of a public skill (needs one agent adapter and its API key)
npx @tanay-bot/skillproof check owner/skill

# Check a local folder before publishing
npx @tanay-bot/skillproof check ./my-skill

# Static scan only: offline, free, no API key, nothing is executed
npx @tanay-bot/skillproof scan ./my-skill

# Machine-readable result, badge URL and README snippet
npx @tanay-bot/skillproof check owner/skill --json --badge
npx @tanay-bot/skillproof check owner/skill --runs 10 --out result.json --badge

# Other useful flags
npx @tanay-bot/skillproof check owner/skill --adapter claude-code --model sonnet --category testing
npx @tanay-bot/skillproof check owner/skill --tasks implement-slugify-001,fix-failing-test-001 --runs 5
npx @tanay-bot/skillproof check owner/skill --sandbox docker        # strong isolation when Docker runs
npx @tanay-bot/skillproof adapters                                  # what is installed and ready
```

Exit codes: `0` ok, `1` check or environment error, `2` bad usage. Errors always
print a hint.

### Try the whole pipeline without API keys

```sh
npm install
npm run build
node dist/cli/index.js check vercel-labs/agent-skills/skills/web-design-guidelines \
  --adapter scripted --runs 3 --badge
```

`--adapter scripted` is an **offline simulator** for demos and tests. It applies
each task's reference solution with a seeded probability and simulates token and
step costs. It does not measure your skill, and its results always say
`Simulated run (scripted adapter). This is not a measurement of your skill.`

## Static scan

`scan` reads only. It never runs skill code, never follows symlinks, and skips
binary and oversized files.

```text
  SKILLPROOF SCAN   obra/systematic-debugging
  Use when encountering any bug, test failure, or unexpected
  behavior, before proposing fixes
  ────────────────────────────────────────────────────────────────────
  Risk      LOW  100/100   0 shell writes · 0 network calls · 0 secrets read
  Scan      6 files · 28.6 KB · static only, nothing was executed
  ────────────────────────────────────────────────────────────────────

  INFO     HYG-001   find-polluter.sh:1
           Executable script present — Script files are present in the
           skill folder. The static scan reads them without running
           them; the A/B check runs them only inside a sandbox.
```

- Rule families: shell (`SHELL`), destructive system commands (`DEST`), network
  (`NET`), file writes (`FS`), secrets and exfiltration (`SEC`), prompt injection
  (`INJ`), obfuscation (`OBF`), hygiene (`HYG`), plus runtime `CHEAT` flags.
- All 18 static rules, severities and thresholds: [docs/scan-rules.md](https://tanay-bot.github.io/skillproof/docs/scan-rules/).
- A static scan is a map of capabilities, not a proof of safety. A skill that
  passes the scan can still fail the A/B test, and the other way round.

## Agent adapters

One interface, one adapter per agent. Skillproof installs the skill where each
agent looks for it and reads usage from the agent's own JSON output.

| Adapter | Agent | Skill folder | API key | Notes |
|---|---|---|---|---|
| `claude-code` | Claude Code (`claude`) | `.claude/skills/` | `ANTHROPIC_API_KEY` | `--output-format json`; counts cache tokens; `num_turns` as steps |
| `codex` | OpenAI Codex (`codex`) | `.agents/skills/` | `CODEX_API_KEY` or `OPENAI_API_KEY` | NDJSON events; sums `turn.completed.usage` |
| `cursor` | Cursor CLI (`agent` / `cursor-agent`) | `.cursor/skills/` | `CURSOR_API_KEY` | Cursor CLI does not report tokens; token fields stay 0 |
| `opencode` | OpenCode (`opencode`) | `.opencode/skills/` | provider key (`OPENCODE_API_KEY`, `ANTHROPIC_API_KEY`, …) | `--standalone --format json`; sums `step_finish` tokens and cost |
| `scripted` | Offline simulator | `.skillproof-skill/` | none | For demos, tests and preview data only; `simulated: true` |

Details and platform guides: [Claude Code](https://tanay-bot.github.io/skillproof/docs/claude-code/) ·
[Codex](https://tanay-bot.github.io/skillproof/docs/codex/) · [Cursor](https://tanay-bot.github.io/skillproof/docs/cursor/) · [OpenCode](https://tanay-bot.github.io/skillproof/docs/opencode/).

## The badge

<p>
  <img src="https://raw.githubusercontent.com/Tanay-bot/skillproof/main/docs/assets/badge-example.svg" alt="Skillproof badge example: grade A, checked 2026-12-22, demo" height="28">
  <img src="https://raw.githubusercontent.com/Tanay-bot/skillproof/main/docs/assets/badge-example-b.svg" alt="Skillproof badge example: grade B, checked 2026-12-22, demo" height="28">
</p>

One line of markdown, a reproducible command behind it:

```md
[![Skillproof badge: A](https://tanay-bot.github.io/skillproof/badge/vercel-labs/web-design-guidelines.svg)](https://tanay-bot.github.io/skillproof/s/vercel-labs/web-design-guidelines)
```

- Small, flat SVG with the grade and the date. Readable at 1× on light and dark
  GitHub themes.
- Clicking opens the scorecard, the task breakdown and the raw runs.
- Also served as a shields.io endpoint (`/badge/<owner>/<slug>.json`) and plain
  JSON (`/s/<owner>/<slug>/result.json`).
- Simulated previews carry an amber `demo` segment. A badge never claims
  "verified" for a simulated run.

## Leaderboard

The leaderboard is a static site ranked by **measured Impact** (delta success
in percentage points), with the score and risk visible. Filters: category,
agent, risk level. No install counts, no star counts in the ranking. The
ranking rule is public: the Method page on the site (`/method/`) and
[`docs/scoring.md`](https://tanay-bot.github.io/skillproof/docs/scoring/).

- 30 real public skills across 6 owners (anthropics, obra, mattpocock,
  addyosmani, vercel-labs, cloudflare) are seeded in [`data/results/`](https://github.com/Tanay-bot/skillproof/tree/main/data/results).
- **Preview data notice:** in this repository the seeded rows were produced
  with the offline simulator (`engine.simulated: true`), because no model API
  keys were used during the build. The risk numbers come from real static scans
  of the real skill files; the impact and cost numbers are simulated. The site
  shows a notice, the badge shows `demo`, and the JSON says `simulated: true`.
- Replace them with real measurements when you have keys:
  `npm run seed -- --adapter claude-code --runs 10` then `npm run site:build`.

## What v0.1 does not do

- No accounts, no login, no dashboard.
- No payment.
- No auto-fixing of skills.
- No "certified" tier yet. Certified checks (N = 10, pinned models, signed
  results, holdout tasks) are [roadmap v0.3](https://github.com/Tanay-bot/skillproof/blob/main/ROADMAP.md). Every v0.1 result is
  `tier: "quick"`.
- No judgement of a skill's idea. It measures execution only.
- No conflicting-skill tests (two skills together) and no CI gate yet. Those are
  roadmap v0.4 and v0.5.

## Honest status of this build

- `scan` is real and offline. It fetched and scanned real public skills from
  GitHub during this build.
- The A/B runner is real, with a fresh sandbox per run, staged test scripts,
  check-driven success, timeouts, cheat flags, and a local sandbox that uses
  `sandbox-exec` on macOS plus a scrubbed environment. A Docker sandbox provider
  is included but could not be exercised on the build machine because its Docker
  daemon was not running.
- The four real adapters were built from the documented CLIs and tested with
  stub executables and parsers. They were not run against live model APIs here,
  because no API keys were present.
- The 30 seeded results are preview data from the simulator, clearly marked
  everywhere. They are not measurements of those skills.

## Development

Requirements: Node 20.11 or newer (Node 24 tested), npm, git. Docker is optional
(stronger sandbox). Python 3 is optional for some skill files; the bundled tasks
need only bash, Node and git.

```sh
npm install
npm run verify        # typecheck + build + tests (207 tests)
npm run site:build    # static site -> site/dist (48 pages with the seed data)
npm run site:dev      # preview on http://127.0.0.1:4173
npm run seed          # re-run the 30 public skills through the pipeline
npx tsx scripts/task-qa.ts --real-sandbox   # prove all 25 tasks fail broken, pass fixed
npm run demo:gif      # rebuild docs/assets/demo.gif from a result file
```

Useful entry points:

| Path | What it is |
|---|---|
| `src/core/` | shared types, config, errors, utilities; contracts in [docs/CONTRACTS.md](https://github.com/Tanay-bot/skillproof/blob/main/docs/CONTRACTS.md) |
| `src/fetch/` | GitHub tarball + local loader, Agent Skills format validation |
| `src/scan/` | static scanner, rule catalog, redaction, risk model |
| `src/tasks/` + `tasks/` | task loader and 25 bundled tasks (setup, check, reference fix) |
| `src/runner/` | A/B runner, sandbox providers, cheat detection, adapters |
| `src/score/` | Wilson/Newcombe statistics, score model, caps, grades, advice |
| `src/report/` + `src/schema/` | scorecard text, SVG badge, result builder, JSON Schema validation |
| `src/cli/` | the `skillproof` command |
| `schema/result.schema.json` | published result format, schema 1.0 |
| `site/` | static site generator and design system ([docs/DESIGN.md](https://github.com/Tanay-bot/skillproof/blob/main/docs/DESIGN.md)) |
| `data/results/` | published result JSON files (the leaderboard rows) |
| `docs/` | guides, launch kit, plan and contracts |

Contributing: read [CONTRIBUTING.md](https://github.com/Tanay-bot/skillproof/blob/main/CONTRIBUTING.md) and
[docs/tasks.md](https://tanay-bot.github.io/skillproof/docs/tasks/). Good first issues are listed in
[docs/good-first-issues.md](https://tanay-bot.github.io/skillproof/docs/good-first-issues/).

## Roadmap

- **v0.1** (this release): one command, one scorecard, one badge, static
  leaderboard, four adapters, offline scan, 25 tasks.
- **v0.2**: community tasks and category packs.
- **v0.3**: certified checks (N = 10, pinned models, signed results, holdout
  tasks).
- **v0.4**: conflicting skills.
- **v0.5**: CI gate (`--min-score`).
- **Later**: public API for marketplaces.

See [ROADMAP.md](https://github.com/Tanay-bot/skillproof/blob/main/ROADMAP.md) for details.

## Contributors

Built by the Skillproof contributors. Add your name here in your first pull
request, or ask for an invite to the contributor wall.

## License

[MIT](https://github.com/Tanay-bot/skillproof/blob/main/LICENSE) © 2026 Skillproof contributors.

Measure, do not judge.
