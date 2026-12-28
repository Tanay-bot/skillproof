# Skillproof — Master Plan, Milestones & Waves

Source documents: `Skillproof — Project Spec (v0.1, December 2026)` and
`Skillproof — Growth Strategy`. This plan turns both into one shippable v0.1
release: the product, the web presence, and the launch kit.

## 1. What the documents ask for

**Product (spec).** One command, one scorecard, one badge.

- `npx @tanay-bot/skillproof check owner/skill` runs an A/B test on the agent itself:
  same tasks, same model, same limits; run without the skill and with the
  skill; repeat N times; report the difference with honest error bars.
- Three-part scorecard: **Impact** (success delta + 95% CI), **Cost** (tokens,
  steps, seconds), **Risk** (static scan: shell, network, file writes, secret
  reads, prompt injection, obfuscation). Then one **Skillproof Score** (0–100)
  and a letter grade.
- Hard score rules: no measured impact cannot score high; HIGH risk is capped;
  a skill that harms the agent cannot pass; raw numbers are always shown.
- `scan` works offline with no API key. The badge is a small SVG linking to a
  full result page with raw runs. The leaderboard is a static site ranked by
  measured Impact with filters for category, agent, and risk.
- Architecture: `cli/`, `fetch/`, `scan/`, `tasks/`, `runner/` (+ adapters and
  sandbox), `score/`, `report/`, `site/`. TypeScript + Node, Docker sandboxes,
  static site, JSON files, JSON Schema result format.
- v0.1 is done when all eight checklist items in spec §7 hold.

**Growth (strategy).** The badge is the engine; the README is the product
page; the leaderboard is the search loop; honest data posts are the content
loop.

- Phase 0 assets: polished README with a 30-second demo GIF and a one-line
  install; 60-second demo video script; "How it works" page; "Check your skill
  in 60 seconds" docs; seeded leaderboard (20–30 real skills, never empty);
  launch posts (HN, X, Reddit, Discord, newsletter); 30-person outreach list
  template; good-first-issues; issue/PR templates; CONTRIBUTING,
  CODE_OF_CONDUCT, LICENSE, public roadmap; contributor wall.

**Reality of this machine (checked before planning).**

| Fact | Consequence |
|---|---|
| Node 24, npm, git, python3, network to npm and GitHub | Full build, tests, real GitHub fetches and real static scans are possible |
| Docker CLI present, daemon not running | Ship the Docker sandbox provider, but every run here uses the local sandbox; Docker path is exercised by unit tests only until the daemon runs |
| `claude` CLI installed, no API keys in env; no `codex`, `cursor-agent`, `opencode` | Real adapters are implemented to the documented CLIs and tested with stub executables. No real model runs happen in this session (they would need keys and spend quota). An offline `scripted` simulator drives end-to-end tests and the seeded preview leaderboard, and every simulated result is marked `simulated: true` in JSON, CLI, pages, and badge |
| `sandbox-exec` present (macOS) | Local sandbox uses a per-run OS profile on macOS, scrubbed env, fresh temp workspace, process-group timeouts; Docker remains the strong boundary |

## 2. Swarm model

- **Wave** = one parallel batch of agents (or lead work) with a single goal
  and a hard exit check. Every wave ends with `npm run typecheck`, the tests it
  touches, and a short report.
- **Milestone** = a shippable group of waves with a checklist from the spec.
- Agents never touch files owned by another wave; shared contracts live in
  `src/core/types.ts`, `schema/result.schema.json`, `docs/CONTRACTS.md`.
- The lead (me) owns contracts, integration, seeded data verification, the
  final build, and the audit.

## 3. Milestones (8 milestones, 20 waves)

| # | Milestone | Waves | Outcome | Exit criteria |
|---|---|---|---|---|
| M0 | Foundation & contracts | **2** (W0.1–W0.2) | Repo scaffold, tooling, shared types, result JSON Schema, design direction, sample fixture | `tsc` compiles core; schema is valid draft 2020-12; fixture validates |
| M1 | Trust engine: fetch + static scan | **2** (W1.1–W1.2) | `fetch` (GitHub tarball + local), Agent Skills validation, offline scanner with rule catalog and risk model | Unit tests for locators, format errors, every rule family; real fetch + scan of public skills offline, no key |
| M2 | Task library | **2** (W2.1–W2.2) | 25 bundled tasks: 5 each for coding, testing, docs, git, review; each with `setup.sh`, `check.sh`, `solution.sh`, `task.yaml` | W2.2 harness: every task fails before the fix, passes after `solution.sh`; lint clean; offline, deterministic |
| M3 | A/B runner, sandbox, adapters | **3** (W3.1–W3.3) | `runCheck`, local + Docker sandboxes, cheat flags, 4 real adapters + `scripted` simulator | Runner test with simulator passes on all 5 categories; stub-CLI tests parse each adapter's output; sandbox isolation checks pass (no host secrets, no writes outside workspace, timeout kill) |
| M4 | Scoring, scorecard, badge | **2** (W4.1–W4.2) | Wilson/Newcombe statistics, locked score model, caps, grades, verdict notes, text scorecard, JSON builder + validator, SVG badge | Stats tests against known values; caps and grade bands covered; badge renders on light/dark; scorecard matches spec layout |
| M5 | CLI | **2** (W5.1–W5.2) | `check`, `scan`, `adapters`, flags (`--json`, `--badge`, `--out`, `--runs`, `--adapter`, …), clear errors | End-to-end: `check` on a real public skill with `--adapter scripted` prints the scorecard; `scan` on a real public skill offline; `--json` output validates against schema |
| M6 | Web: site, leaderboard, result pages, docs | **4** (W6.1–W6.4) | Static site generator + design system; landing; leaderboard with filters; per-skill result pages with raw runs; badge endpoints; method page; docs site; 24+ real skills seeded and built | `site/dist` builds with zero external runtime requests; leaderboard lists ≥ 24 skills ranked by Impact with category/agent/risk filters; every SVG badge and result page exists; preview served on 127.0.0.1 |
| M7 | Launch kit & v0.1.0 release | **3** (W7.1–W7.3) | README with demo GIF + one command; demo GIF generated from real CLI output; launch posts, outreach list, video script; community files, templates, CI workflows, roadmap, good first issues; audit and fixes | README first screen has name, one line, GIF, one command; audit findings resolved; `npm run verify` passes; v0.1 checklist complete |

**Total: 8 milestones, 20 waves.** Waves without a dependency between them run
in the same parallel batch (shown in §5).

## 4. Wave schedule

| Wave | Milestone | Agents / owner | Work | Exit check |
|---|---|---|---|---|
| W0.1 | M0 | Lead | Scaffold, package.json, tsconfig, core types, config, errors, util, JSON Schema, DESIGN, CONTRACTS, PLAN | scaffold compiles |
| W0.2 | M0 | Lead | Sample fixture (`fixtures/sample-result.json`), contract notes for agents | fixture validates against schema |
| W1.1 | M1 | Scan agent | `src/scan/**`: rules, scanner, risk model, redaction, summary, tests | `tests/scan*.test.ts` pass |
| W1.1 | M1 | Fetch agent | `src/fetch/**`: locators, tarball download + safe extract, skill discovery, validation, tests | `tests/fetch*.test.ts` pass (online + offline) |
| W2.1 | M2 | Tasks agent | `src/tasks/**` + `tasks/**`: loader, category detection, selection, 25 tasks | task lint passes for 25 tasks |
| W4.1 | M4 | Score agent | `src/score/**`: Wilson/Newcombe, impact, cost, score model, caps, grades, advice, tests | `tests/score*.test.ts` pass |
| W4.1 | M4 | Report agent | `src/schema/**`, `src/report/**`: validator, result builder, scorecard text, SVG badge, tests | `tests/report*.test.ts`, `tests/schema*.test.ts` pass |
| W1.2 | M1 | Lead + Scan/Fetch | Validate scan + fetch on real public skills (anthropics/skills, obra/superpowers); tune rules | 5 real skills fetched and scanned offline |
| W2.2 | M2 | Task-QA agent | Execute every task: broken → fail, `solution.sh` → pass, `check.sh` cannot be gamed trivially; fix weak tasks | 25/25 tasks pass harness |
| W3.1 | M3 | Runner agent | `runner.ts`, `prompt.ts`, local + sandbox-exec + Docker sandbox, cheat detection, tests | simulator runs work; isolation tests pass |
| W3.2 | M3 | Adapters agent | `adapters/**`: claude-code, codex, cursor, opencode, scripted; parsers; stub-CLI tests | `tests/adapters*.test.ts` pass |
| W3.3 | M3 | Lead + Runner/Adapters | Wire runner ↔ adapters ↔ tasks; end-to-end simulator run; fix seams | `runCheck` output is consistent on all 5 categories |
| W6.1 | M6 | Site agent | Generator, data loader, design system, layout, landing page, fonts, assets | `site:build` produces `index.html` from results/fixture |
| W6.2 | M6 | Site agent | Leaderboard (filters, sort, URL state, mobile), result pages (charts, raw runs, copy badge), badge + shields endpoints, method page, 404, sitemap | all routes generated; JS filter logic tested manually via DOM-free unit or build check |
| W6.3 | M6 | Docs agent | `docs/*.md` guides (how it works, quickstart, 4 platform guides, scoring, scan rules, tasks, result format, security, FAQ); community files, templates, CI workflows, roadmap, good-first-issues | docs build into site pages; internal links resolve |
| W5.1 | M5 | CLI agent | `src/cli/**`, `src/index.ts`: commands, options, pretty output, error UX, progress, tests | CLI tests pass with temp fixtures |
| W5.2 | M5 | Lead + CLI | Real-skill end-to-end: `scan ./local`, `scan owner/repo`, `check --adapter scripted`, `--json --badge`; fix issues | commands work against real public skills |
| W6.4 | M6 | Seed agent | `seed/skills.json` (≥ 24 real public skills across owners), `scripts/seed.ts`, run pipeline, write `data/results/*.json`, rebuild site | ≥ 24 result files validate; leaderboard shows ≥ 24 rows ranked by Impact |
| W7.1 | M7 | GIF + README | `scripts/demo-gif.ts` → `docs/assets/demo.gif` from real CLI frames; README first screen, scorecard, commands, status, roadmap, contributor wall | GIF exists and README embeds it |
| W7.2 | M7 | Launch agent | HN, X, Reddit (r/ClaudeAI, r/LocalLLaMA, r/cursor), Discord, newsletter drafts; 30-person outreach list template; 60-second video script; launch-day checklist; post-launch 8-week plan | all drafts reference real numbers from our runs/docs; no fake claims |
| W7.3 | M7 | Lead + Auditor | Full verify, audit, fixes, final build, release notes (`CHANGELOG.md`), tag-ready state | audit findings fixed; `npm run verify` + `site:build` pass |

## 5. Parallel execution batches (critical path)

```
Batch A  (M0.2, M1.1, M2.1, M4.1)   Lead fixture  +  Scan  | Fetch | Tasks | Score | Report
Batch B  (M3.1, M3.2, M6.1, M6.2, M6.3)   Runner | Adapters | Site | Docs+community
Batch C  (M2.2, M3.3, M5.1)   Task-QA | Lead integration | CLI
Batch D  (M5.2, W7.1)   Lead e2e + GIF/README
Batch E  (W6.4)   Seed real skills + site build
Batch F  (W7.2)   Launch kit
Batch G  (W7.3)   Audit → fixes → final verify
```

Parallelism: up to 5 agents per batch, 8 waves overlap; critical path M0 → M1/M4
→ M3 → M5 → M6.4 → M7.

## 6. Quality gates (apply to every wave)

1. Types: `npm run typecheck` (covers `src`, `tests`, `site`, `scripts`). No
   `any` in exported APIs, no `@ts-ignore`.
2. Tests: focused `node:test` files for the wave; deterministic, offline by
   default, no real model calls, no network in unit tests (online tests are
   clearly named and skippable with `SKILLPROOF_SKIP_NETWORK=1`).
3. Contracts: no edits to another owner's files; deviations reported.
4. Honesty: simulated data is always labeled; "no clear effect" is reported as
   a valid result; badging never implies more certainty than the data supports.
5. Safety: untrusted skill files never executed outside a sandbox; setup/check
   get scrubbed env; evidence in findings is redacted.
6. UX: errors carry a hint; output fits 72 columns; no emoji.
7. Lead integration: `npm run build && npm test` plus the milestone exit check
   before the next dependent wave starts.

## 7. Risks and answers

| Risk | Mitigation |
|---|---|
| Parallel agents diverge on shared shapes | Contracts + types + schema fixed in M0; fixture validates the shape; lead integrates each batch |
| No Docker daemon here | Local sandbox (sandbox-exec on macOS, scrubbed env, process groups) is the default; Docker provider implemented and unit-tested; limitation stated in docs and final report |
| No API keys / agent CLIs | Adapters built to documented CLIs and tested with stub executables; simulator powers tests and the preview leaderboard; all simulated rows carry `engine.simulated: true` and a visible notice |
| Small N makes CIs wide | Expected and honest: quick checks often say "no clear effect"; seeded preview rows use N = 10 per side; docs explain N and CI |
| Simulated preview rows mistaken for real measurements | Banner on leaderboard, notice on result pages, `demo` badge segment, `simulated` flag in JSON, README note; `npm run seed -- --adapter claude-code` replaces them with real runs |
| Site scope creep | Static generator, no framework, no external runtime requests, design locked in DESIGN.md |
| Task library quality | Dedicated Task-QA wave (W2.2) that executes every task in both broken and fixed states |

## 8. Final status (all 20 waves complete)

| Wave | Status | Result |
|---|---|---|
| W0.1 | done | Scaffold, package.json, tsconfig, core types/config/errors/util, JSON Schema, DESIGN, CONTRACTS, PLAN |
| W0.2 | done | `fixtures/sample-result.json` (schema-valid, score 87 A-) + agent briefs |
| W1.1 | done | `src/scan` (18 static rules) and `src/fetch` (locators, tarball, validation); 56 tests |
| W1.2 | done | Real skills fetched and scanned offline; scanner tuned (placeholder args, Markdown secret false positives, rule+file risk counting, SEC-004) |
| W2.1 | done | `src/tasks` loader + 25 tasks (5 × coding, testing, docs, git, review) |
| W2.2 | done | `scripts/task-qa.ts`: 25/25 tasks fail broken → pass with the reference fix; 5/5 categories pass in the real local sandbox with OS isolation active |
| W3.1 | done | Runner, local/Docker sandbox providers, cheat detection, timeouts; real `sandbox-exec` isolation probe fixed and verified |
| W3.2 | done | Adapters: claude-code, codex, cursor, opencode, scripted; 35 tests with stub CLIs |
| W3.3 | done | Runner ↔ adapters ↔ tasks wired; simulator runs on all 5 categories; git task checks ignore runner staging folders |
| W4.1 | done | Score/stats (Wilson, Newcombe, locked score model, caps, grades, advice) and report/schema (scorecard, badge, buildResult, Ajv validator) |
| W4.2 | done | 97 statistics/scoring/report/schema tests; fixture and seeded results recompute identically |
| W5.1 | done | CLI: `check`, `scan`, `adapters`, all flags, hints, exit codes; 13 tests |
| W5.2 | done | Real end-to-end: offline `scan` on public skills; `check --adapter scripted` on public skills; `--json --badge --out` valid against schema |
| W6.1 | done | Site generator, data loader, design system, self-hosted fonts, landing page; visual QA via headless Chrome screenshots |
| W6.2 | done | Leaderboard (filters, sort, URL state, mobile cards), result pages, badge + shields endpoints, method, 404, sitemap, docs renderer |
| W6.3 | done | 13 docs pages, community files, issue/PR templates, 3 GitHub workflows, roadmap, 15 good-first issues, 11 launch-kit files |
| W6.4 | done | 30 real public skills (6 owners, 5 categories) seeded through the full pipeline: 3,000 simulated runs, 30 schema-valid results, 48-page site build. Preview data is labeled simulated everywhere |
| W7.1 | done | `scripts/demo-gif.ts` → `docs/assets/demo.gif` (9 frames, 1040×640, 62 KB) from a seeded result; README with GIF, one command, scorecard, honest status |
| W7.2 | done | Launch kit: HN, X, Reddit, Discord/Slack, newsletter, 60s video script, outreach template, launch-day checklist, 8-week plan, content calendar |
| W7.3 | done | Full verify, audit, fixes, release notes (`CHANGELOG.md`), final site build |

### Verification summary

- `npm run verify` (typecheck + build + tests): passes, 207/207 tests, 0 failures.
- `npx tsx scripts/task-qa.ts --real-sandbox`: 25/25 tasks, real sandbox isolation active.
- `npm run seed -- --runs 10` (scripted): 30/30 results, all schema-valid, all marked simulated.
- `npm run site:build`: 48 pages (30 result pages, 13 docs, landing, leaderboard, method, 404), 30 badges, 30 result JSON files, `data/index.json`.
- Not verified on this machine: live model calls for the four real adapters (no API keys), and Docker sandbox execution (daemon not running).
