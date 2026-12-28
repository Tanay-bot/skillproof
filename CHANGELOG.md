# Changelog

All notable changes to Skillproof are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
semantic versioning with the roadmap in [ROADMAP.md](ROADMAP.md).

## [0.1.1] — 2026-12-28

### Added

- **npm release**: `@tanay-bot/skillproof@0.1.1` is published on npm
  (https://www.npmjs.com/package/@tanay-bot/skillproof), so
  `npx @tanay-bot/skillproof ...` runs from any folder. The CLI `bin` path is
  `dist/cli/index.js`, and `repository.url` uses npm's normalized
  `git+https://github.com/Tanay-bot/skillproof.git` form.
- **Live site**: GitHub Pages deployment at
  `https://tanay-bot.github.io/skillproof/`. The Pages workflow deploys on
  every push to `main` and reads the deployed base URL from
  `actions/configure-pages`.
- **Subpath hosting**: when `SKILLPROOF_SITE_URL` includes a path, the site
  generator prefixes root-absolute URLs in HTML and CSS, rebases stored badge
  and result links, and the preview server serves the build under the same
  prefix.
- **Launch kit links**: drafts in `docs/launch/` now use the live repo, site,
  npm, demo GIF, schema and good-first-issue URLs. Numeric and real-run
  placeholders stay until real runs exist.

### Changed

- npm package renamed to `@tanay-bot/skillproof` because the unscoped
  `skillproof` name on npm belongs to another package. CLI install commands in
  the README, docs, launch kit, site and tests now use
  `npx @tanay-bot/skillproof ...`; the installed `skillproof` command name is
  unchanged. Added publish metadata to `package.json` (`publishConfig` public
  access, `repository`, `homepage`, `bugs`) and a `#!/usr/bin/env node`
  shebang to the CLI entry point.
- Default public site URL (`SITE_URL`) is now
  `https://tanay-bot.github.io/skillproof`, so CLI scorecards, badges, seeded
  results and docs link to the live site. Set `SKILLPROOF_SITE_URL` to use a
  custom domain.

### Fixed

- npm package page README now links the demo GIF, badge examples, docs and repo
  files with live-site or GitHub URLs, so they resolve on npm, and the stale
  "not on npm yet" note is gone. `bin` is `dist/cli/index.js` and
  `repository.url` is the `git+https://` form npm expects, so npm publish keeps
  the CLI executable.

## [0.1.0] — 2026-12-22

The first release: one command, one scorecard, one badge.

### Added

- **CLI** (`skillproof`): `check [locator]`, `scan [locator]`, `adapters`, with
  `--adapter`, `--model`, `--runs`, `--category`, `--tasks`, `--sandbox`,
  `--json`, `--badge`, `--out`, `--ref`, `--path`, `--keep`, `--no-color`,
  `--verbose`. Clear errors with hints; exit codes 0 (ok), 1 (check or
  environment error), 2 (usage).
- **Fetch**: GitHub tarball loader (`owner/repo[/path][@ref]`, GitHub URLs) and
  local folders; Agent Skills format validation (`SKILL.md` frontmatter:
  `name`, `description`, optional fields); safe extraction; candidate hints for
  multi-skill repos.
- **Static scan** (offline, read-only): 18 rules across shell, destructive,
  network, file write, secrets/exfiltration, prompt injection, obfuscation and
  hygiene. Risk score 0–100 with HIGH/MEDIUM/LOW levels, counts and summary
  line. Secrets rules apply to code files; Markdown pages are still scanned for
  injection and command rules. Evidence is redacted.
- **Task library**: 25 bundled tasks (5 each for coding, testing, docs, git,
  review), each with `task.yaml`, `setup.sh`, `check.sh` and a reference
  `solution.sh`; task QA harness that proves every task fails broken and passes
  fixed, including inside the real local sandbox.
- **A/B runner**: fresh sandbox per run, interleaved baseline/skill runs,
  staged tests, check-driven success, setup/check timeouts, process-group kill,
  cheat flags (test tampering, test references, test-script copies, env
  probing), log truncation, wall-time fallback.
- **Sandboxes**: local sandbox with a scrubbed environment, temporary
  root/workspace/home/tmp per run, and `sandbox-exec` OS isolation on macOS
  (blocks writes outside the run root and blocks network when the run is
  offline); Docker sandbox provider (`node:22-bookworm`, `--network none` when
  offline) with automatic selection and clear errors.
- **Adapters**: `claude-code`, `codex`, `cursor`, `opencode` (documented CLIs,
  JSON/NDJSON usage parsing, minimal env passthrough, safe shell quoting) and
  the offline `scripted` simulator for demos/tests/preview data.
- **Statistics and scoring** (model 1.0): Wilson score intervals, Newcombe
  hybrid-score interval (method 10) for the difference in success rates,
  helpful/harmful/no-clear-effect verdicts, cost deltas, impact/cost/risk
  components (60/25/15), five score caps (cheat 0, harms 20, no clear effect
  54, high risk 49, medium risk 79), 12 grade bands, and data-backed strengths
  and fixes.
- **Reports**: 72-column scorecard text (color optional), result builder,
  JSON Schema 1.0 validator (Ajv 2020-12), SVG badge (grade + date, amber
  `demo` segment for simulated results, light/dark GitHub friendly), badge and
  page URL helpers, README markdown snippet.
- **Web**: static site generator and design system — landing page,
  leaderboard (search, category chips, agent and risk filters, sort, URL
  state, mobile cards), per-skill result pages (grade seal, proof strip,
  impact plot, cost panel, risk ledger, task breakdown, raw runs), badge SVG
  and shields.io endpoints, per-skill `result.json`, `/data/index.json`,
  method page, docs site from Markdown, 404, sitemap, robots, self-hosted
  fonts, zero external runtime requests.
- **Docs**: how it works, quickstart, platform guides for Claude Code, Codex,
  Cursor and OpenCode, scoring and statistics, scan rules, tasks, result
  format, security, FAQ, good first issues; CONTRIBUTING, CODE_OF_CONDUCT,
  SECURITY, ROADMAP, MIT LICENSE; issue templates, PR template, CI, Pages and
  optional check workflows.
- **Launch kit**: Hacker News, X thread, Reddit (r/ClaudeAI, r/LocalLLaMA,
  r/cursor), Discord/Slack, newsletter email, 60-second video script, outreach
  list template, launch-day checklist, post-launch 8-week plan, content
  calendar.
- **Seed data**: 30 real public skills from 6 GitHub owners through the full
  pipeline with the offline simulator: 30 schema-valid results, 3,000 runs,
  48-page site build. Every simulated result is marked `simulated: true`.
- **Demo GIF**: `docs/assets/demo.gif` (9 frames, 1040×640) generated from a
  seeded result by `scripts/demo-gif.ts`, with a pure TypeScript GIF encoder.

### Known limits

- Live model runs and the four real adapters were tested with stub CLIs only;
  no API keys were available on the build machine.
- The Docker sandbox provider is unit-tested; it was not exercised against a
  running Docker daemon.
- The seeded leaderboard is preview data from the simulator. Replace it with
  real runs (`npm run seed -- --adapter claude-code --runs 10`).
- No certified tier, conflicting-skill tests, CI gate or public API yet (see
  ROADMAP.md).
