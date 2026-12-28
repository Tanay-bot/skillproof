---
title: "Good first issues"
description: "Small, well-scoped contributions for new contributors. Open on GitHub with the labels shown."
section: "Start here"
order: 3
---

# Good first issues

These are small, well-scoped tasks for a first contribution. All 15 are open
on GitHub with the labels shown
(<https://github.com/Tanay-bot/skillproof/issues?q=label%3A%22good+first+issue%22>).
Keep 10 or more open at all times.

Labels used: `good first issue`, plus one area label such as `area: scan`,
`area: tasks`, `area: adapters`, `area: runner`, `area: score`, `area: site`,
`area: docs`, `area: cli`.

## 1. Add a scan rule for DNS lookup tools

- **Labels:** `good first issue`, `area: scan`
- **What:** Flag `nslookup`, `dig` and `host` in shell and code files as
  network calls, with tests and a clear message.
- **Files:** `src/scan/rules.ts`, `tests/scan.test.ts`, `docs/scan-rules.md`
- **Done when:** new rule IDs have positive and negative tests, the counts map
  to `networkCalls`, and the rules doc lists them.

## 2. Explain the scorecard in plain words inside the CLI help

- **Labels:** `good first issue`, `area: cli`
- **What:** Add a short paragraph and one example to `skillproof check --help`
  that explains Impact, Cost, Risk, Score and Grade.
- **Files:** `src/cli/`
- **Done when:** `--help` shows it, with no more than 10 lines.

## 3. Flag PowerShell network aliases `iwr` and `irm` in the scan

- **Labels:** `good first issue`, `area: scan`
- **What:** `NET-001` catches `Invoke-WebRequest` and `Invoke-RestMethod`, but
  not their common aliases `iwr` and `irm`. Add word-bounded patterns for both
  so `iwr https://example.com` and `irm https://example.com/x.ps1` count as
  network calls, without matching plain words such as "firm".
- **Files:** `src/scan/rules.ts`, `tests/scan.test.ts`, `docs/scan-rules.md`
- **Done when:** tests cover `iwr` and `irm` as network calls and a plain word
  as a negative case, and the rules doc mentions both aliases under `NET-001`.

## 4. Add a task: fix a broken YAML config

- **Labels:** `good first issue`, `area: tasks`
- **What:** New coding or docs task where a service config has wrong indentation
  and a wrong key, and `check.sh` parses the YAML and tests the expected
  values.
- **Files:** `tasks/<category>/<new-id>/`
- **Done when:** setup then check fails, solution then check passes, lint is
  clean, offline and fast.

## 5. Add a task: squash a branch with an interactive-free command

- **Labels:** `good first issue`, `area: tasks`
- **What:** A Git task for a different history shape than the existing squash
  task (for example, reorder two commits or drop one commit).
- **Files:** `tasks/git/<new-id>/`
- **Done when:** the check inspects both history and final files.

## 6. Handle GitHub rate-limit errors with a clear hint

- **Labels:** `good first issue`, `area: fetch`
- **What:** When the GitHub API returns 403 with rate-limit headers, throw a
  `FetchError` that says to set `GITHUB_TOKEN` or wait, and includes the reset
  time.
- **Files:** `src/fetch/github.ts`, `tests/fetch.test.ts`
- **Done when:** a mocked 403 test asserts the message and hint.

## 7. Add a `skillproof --version` smoke test

- **Labels:** `good first issue`, `area: cli`
- **What:** A CLI test that runs the built or source CLI with `--version` and
  checks it matches `package.json`.
- **Files:** `tests/cli.test.ts`
- **Done when:** the test runs offline and does not print colors.

## 8. Document Windows notes for the local sandbox

- **Labels:** `good first issue`, `area: docs`
- **What:** Add a short section to `docs/quickstart.md` and `docs/security.md`
  about running on Windows: Docker is recommended, WSL works, the local
  sandbox relies on a temp folder there.
- **Files:** `docs/quickstart.md`, `docs/security.md`
- **Done when:** the wording is plain and accurate for the current code.

## 9. Add an Open Graph social card for result pages

- **Labels:** `good first issue`, `area: site`
- **What:** Generate a simple SVG or PNG social preview per result page with
  the skill name, grade and score, and wire the `og:image` meta tag.
- **Files:** `site/`
- **Done when:** the build outputs the file, no external requests are needed,
  and every page has a fallback image.

## 10. Add a leaderboard "newest" sort option test plan and URL state check

- **Labels:** `good first issue`, `area: site`
- **What:** Check that every leaderboard control (search, category, agent,
  risk, sort) writes to the URL query and restores state on reload. Fix any
  gaps you find.
- **Files:** `site/static/site.js`, `site/lib/`
- **Done when:** reloading a filtered URL shows the same filter values and
  rows.

## 11. Add a scan rule for `chmod +x` on downloaded files

- **Labels:** `good first issue`, `area: scan`
- **What:** `chmod +x` in a shell script is a common step after `curl -o`. It
  is currently part of the generic shell write rule. Add a focused rule or
  refine the message so the finding says a file is made executable.
- **Files:** `src/scan/rules.ts`, `tests/scan.test.ts`, `docs/scan-rules.md`
- **Done when:** tests cover `chmod +x` inside a code fence and in a script.

## 12. Add `scan --format json` line summary for CI logs

- **Labels:** `good first issue`, `area: cli`
- **What:** With `--json`, also print a one-line human summary to stderr:
  `scan owner/skill: LOW risk (score 88), 2 findings`.
- **Files:** `src/cli/`
- **Done when:** stdout stays valid JSON and the summary goes to stderr only.

## 13. Add an adapter stub test for prompt quoting

- **Labels:** `good first issue`, `area: adapters`
- **What:** Add a stub-CLI test that passes a task prompt containing single
  quotes, double quotes, backticks and newlines through each adapter, and
  checks the received prompt is byte-identical.
- **Files:** `tests/adapters.test.ts`
- **Done when:** all four CLI adapters pass the test.

## 14. Add a "What changed" section to the result page docs

- **Labels:** `good first issue`, `area: docs`
- **What:** A short paragraph in `docs/result-format.md` explaining how
  `checkedAt`, `ref` and `engine.model` let a reader see whether a result is
  stale.
- **Files:** `docs/result-format.md`
- **Done when:** the section links to the badge date and the raw runs.

## 15. Add a contributing tip for running one task by hand

- **Labels:** `good first issue`, `area: docs`
- **What:** Add a small helper script or doc snippet that runs a single task
  three ways: broken, after the reference fix, and with the simulator.
- **Files:** `docs/tasks.md` or `scripts/`
- **Done when:** a new contributor can follow it in under 5 minutes.
