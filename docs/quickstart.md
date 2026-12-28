---
title: "Check your skill in 60 seconds"
description: "Install, run a scan, run a check, read the scorecard, and put the badge in your README."
section: "Start here"
order: 2
---

# Check your skill in 60 seconds

One command, one scorecard, one badge.

## Before you start

- **Node.js 20.11 or newer.** v0.1 was built and tested on Node 24.
- **For a real check:** one agent CLI and its API key. The default adapter is
  Claude Code (`claude` plus `ANTHROPIC_API_KEY`). Codex, Cursor and OpenCode
  are also supported. See the [platform guides](#platform-guides).
- **For an offline demo:** the `scripted` adapter needs no CLI and no key. It
  is a simulator. Its output is marked "Simulated run" and is **not** a
  measurement of your skill.

> [!NOTE]
> **Pre-release note.** v0.1.0 is not yet on npm. The package name is
> `@tanay-bot/skillproof` (the unscoped `skillproof` name is taken). Until the
> first release, run the CLI from source. The commands below work the same
> way; replace `npx @tanay-bot/skillproof` with `node dist/cli/index.js`.

```bash
git clone https://github.com/Tanay-bot/skillproof.git
cd skillproof
npm install
npm run build
node dist/cli/index.js --help
```

## The 60-second path

### 1. Scan your skill offline (free, no key)

```bash
npx @tanay-bot/skillproof scan ./my-skill
```

The scan reads every file and never runs it. It reports shell access, network
calls, file writes, secret reads, prompt-injection patterns and obfuscated
code. It works offline in under a second for a typical skill.

### 2. Run the full A/B check on the folder

```bash
npx @tanay-bot/skillproof check ./my-skill
```

Skillproof fetches or reads the skill, scans it, picks five tasks that match
the skill's category, runs each task with and without the skill, and prints the
scorecard.

### 3. Or check a skill straight from GitHub

```bash
npx @tanay-bot/skillproof check owner/skill
npx @tanay-bot/skillproof check anthropics/skills/skills/pdf
npx @tanay-bot/skillproof check owner/repo/skills/my-skill@v1.2.0
```

`owner/repo` uses the repository root. `owner/repo/sub/path` picks one skill
inside a monorepo. Add `@ref` to pin a branch, tag or commit. Full GitHub URLs
also work.

### 4. Try the offline demo

```bash
npx @tanay-bot/skillproof check ./my-skill --adapter scripted --runs 10
```

This runs the whole pipeline with the offline simulator. Every output line
says it is simulated. Use it to learn the UI, test the pipeline, or try the
badge wiring. Do not use it as proof of your skill.

## Read the scorecard

```text
  SKILLPROOF   anthropics/pdf
  ──────────────────────────────────────────────────────────────────────
  Impact    +26.7% task success   95% CI [+1.5, +47.6]   60 runs
  Cost      +23.3% tokens · +8.7% steps · +3.4s/task
  Risk      LOW   0 shell writes · 1 network call · 0 secrets read
  ──────────────────────────────────────────────────────────────────────
  Score     87 / 100   Grade A-
  Verified  2026-12-21
  Badge
    https://tanay-bot.github.io/skillproof/badge/anthropics/pdf.svg
  Compare   https://tanay-bot.github.io/skillproof/s/anthropics/pdf
  ──────────────────────────────────────────────────────────────────────
  Breakdown Impact 60/60 · Cost 12.4/25 · Risk 15/15
```

- **Impact** is the success difference (with the skill minus without it), in
  percentage points, with a 95% confidence interval. If the interval contains
  zero, the verdict is "no clear effect".
- **Cost** shows how many more tokens, steps and seconds the skill needs.
- **Risk** comes from the static scan. LOW, MEDIUM or HIGH.
- **Score** adds Impact (0–60), Cost (0–25) and Risk (0–15), then applies the
  caps. See [Scoring](./scoring.md).

A walkthrough of the full page, with raw runs, is on any result page:
`https://tanay-bot.github.io/skillproof/s/<owner>/<skill>`. That is the default
public site URL. Set `SKILLPROOF_SITE_URL` to another origin (for example a
custom domain) before a check or a site build to use different links.

## Useful flags

| Flag | What it does |
|---|---|
| `--runs <n>` | Runs per side per task. Default 3. Try 10 for a tighter interval. |
| `--category <name>` | Force a task category: `coding`, `testing`, `docs`, `git`, `review`. |
| `--tasks <ids\|all>` | Run exact task ids (comma separated) or all 25 bundled tasks. |
| `--adapter <id>` | `claude-code` (default), `codex`, `cursor`, `opencode`, `scripted`. |
| `--model <model>` | Pass a model to the agent CLI. Default lets the CLI choose. |
| `--sandbox <auto\|docker\|local>` | Default `auto`: Docker when the daemon runs, else local. |
| `--json` | Print the result JSON to stdout. Progress goes to stderr. |
| `--out <file>` | Also write the result JSON to a file. |
| `--badge` | Print the badge URL, page URL and README snippet. |
| `--ref <ref>`, `--path <subpath>` | Pin a Git ref or pick a folder in a monorepo. |
| `--keep` | Keep the downloaded skill files for inspection. |
| `--no-color`, `--verbose` | Plain output, or more progress detail. |

### Write a result file and get the badge

```bash
npx @tanay-bot/skillproof check owner/skill --json --out result.json --badge
```

### Put the badge in your README

Add one line of Markdown:

```markdown
[![Skillproof badge: A-](https://tanay-bot.github.io/skillproof/badge/owner/skill.svg)](https://tanay-bot.github.io/skillproof/s/owner/skill)
```

The badge shows the grade and the date of the check. The link opens the full
scorecard with the raw runs. Replace `owner/skill` with your skill id.

`npx @tanay-bot/skillproof check ... --badge` prints this snippet for you.

For a local folder (`./my-skill`), the page and badge are not public yet. The
CLI prints a note in place of the snippet. Add the result JSON to
`data/results/` and rebuild the site to publish them, or run the check on the
GitHub skill (`owner/repo`) to get a public page.

## Platform guides

- [Check a Claude Code skill](./claude-code.md)
- [Check a Codex skill](./codex.md)
- [Check a Cursor skill](./cursor.md)
- [Check an OpenCode skill](./opencode.md)

## Troubleshooting

| Symptom | What to do |
|---|---|
| `Claude Code adapter is not ready` | Install the CLI (`npm install -g @anthropic-ai/claude-code`) and set `ANTHROPIC_API_KEY`. Run `npx @tanay-bot/skillproof adapters` to see what is missing. |
| Docker is not running | With `--sandbox auto`, Skillproof falls back to the local sandbox and says so. To use Docker, start the daemon. To force local, pass `--sandbox local`. |
| `Several skills were found` | Pass the folder: `owner/repo/<subpath>`, or use `--path <subpath>`. The error lists the candidates. |
| GitHub rate limit | Set `GITHUB_TOKEN` for a higher limit. Check `--ref` values when the ref is not the default branch. |
| Score seems low | Read "What to fix" in the scorecard. "No clear effect" is common with 3 runs per side. Try `--runs 10` and make sure the category fits the skill. |
| Result file does not validate | The schema is in [`schema/result.schema.json`](../schema/result.schema.json). See [Result format](./result-format.md). |

## Quick or certified?

Every v0.1 result is tier `quick`. The `certified` tier (N = 10 runs, pinned
model versions, a signed result file, a separate Certified badge) is planned
for v0.3. Using `--runs 10` gives you more runs today; it does not make the
result certified. See the [roadmap](../ROADMAP.md).
