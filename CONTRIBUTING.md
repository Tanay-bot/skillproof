# Contributing to Skillproof

Thank you for helping. Skillproof is a test suite and trust badge for AI agent
skills. Every useful contribution makes the measurement fairer, faster or
easier to trust.

## Ways to contribute

- **Add or improve a task.** The task set is the heart of the A/B test. See
  [Tasks](./docs/tasks.md).
- **Propose a scan rule.** New risk patterns with tests and a clear message.
- **Improve an adapter.** Make an agent run more reliably or capture more
  accurate tokens, steps and time.
- **Fix or polish the site and docs.** Clear words and honest data matter.
- **Report bugs.** Use the bug report template and include your exact command.
- **Review pull requests.** A second pair of eyes keeps the tests fair.

Good places to start are listed in
[docs/good-first-issues.md](./docs/good-first-issues.md).

## Set up the project

You need Node.js 20.11 or newer, Git, and (optionally) Docker for the Docker
sandbox.

```bash
git clone https://github.com/skillproof/skillproof.git
cd skillproof
npm install
npm run verify        # typecheck + build + tests
npm run site:build    # build the static site into site/dist
npm run site:dev      # preview the site on http://127.0.0.1:4173
```

Try the CLI from source:

```bash
node dist/cli/index.js scan ./some-skill
node dist/cli/index.js check ./some-skill --adapter scripted --runs 3
npm run seed -- --limit 3   # seed a few preview results with the offline simulator
```

## Project layout

| Path | What lives there |
|---|---|
| `src/core/` | Shared types, config, errors and helpers (the contracts). |
| `src/fetch/` | GitHub and local skill loader, Agent Skills format validation. |
| `src/scan/` | Offline static analyzer and rule catalog. |
| `src/tasks/` | Task loader, selection, category detection, lint. |
| `tasks/` | The 25 bundled tasks (`<category>/<id>/`). |
| `src/runner/` | A/B executor, sandboxes, prompts and agent adapters. |
| `src/score/` | Wilson/Newcombe statistics, score model, grades, advice. |
| `src/report/` | Scorecard text, result builder, SVG badge. |
| `src/schema/` | Result validator loaded from `schema/result.schema.json`. |
| `src/cli/` | The `skillproof` command line. |
| `site/` | Static site generator and assets. |
| `docs/` | Documentation pages, guides and launch material. |
| `data/results/` | Published result JSON files (leaderboard rows). |
| `tests/` | Node test runner suites (`*.test.ts`). |

`docs/CONTRACTS.md` explains each module API. Read it before changing a
shared type.

## Code style

- TypeScript strict mode. ESM with `.js` extensions in relative imports.
- No `any` in exported APIs and no `@ts-ignore`.
- Keep new runtime dependencies rare and discuss them in an issue first.
- Errors for users are `SkillproofError` subclasses with a short message and a
  `hint` that says what to do next.
- Tests use `node:test` and `node:assert/strict`. Put them in `tests/` with a
  name that matches the module (`tests/scan.test.ts`).
- No emoji in CLI output, pages or result files. No real model calls in
  tests. Network tests must skip when `SKILLPROOF_SKIP_NETWORK=1`.
- Results must stay honest: never present simulated data as real, always show
  the interval and the run count, and treat "no clear effect" as a valid
  result.

Run focused tests while you work:

```bash
node scripts/test.mjs score      # only test files whose path contains "score"
npm run typecheck                # covers src, tests, site, scripts
```

## Adding a task

1. Open an issue with the **Task proposal** template first.
2. Create `tasks/<category>/<id>/` with `task.yaml`, `setup.sh`, `check.sh`
   and `solution.sh`.
3. Follow the rules in [docs/tasks.md](./docs/tasks.md): offline,
   deterministic, fast, behavior-based checks, no absolute host paths.
4. Verify by hand in a temp folder: `setup.sh` → `check.sh` must fail;
   `solution.sh` → `check.sh` must pass.
5. Run `node scripts/test.mjs tasks` and `npm run typecheck`.
6. Open one pull request per task.

## Adding a scan rule

1. Add the rule metadata and patterns in `src/scan/rules.ts`.
2. Add positive and negative tests in `tests/scan.test.ts`, including the
   evidence redaction path if the rule can match secrets.
3. Update `docs/scan-rules.md`.
4. Avoid false positives on ordinary documentation prose. Code blocks and
   script files are code; prose is only checked for prompt injection.

## Adding or fixing an adapter

- Implement `AgentAdapter` from `src/core/types.ts` in
  `src/runner/adapters/<name>.ts` and register it in `adapters/index.ts`.
- Tests must use stub executables on a temp `PATH`. Never call a real model in
  a test. Cover output parsing, error output, timeouts and missing keys.
- Pass only the environment variables your CLI needs to the agent process.
  Never log keys.
- Update the platform guide in `docs/`.

## Pull requests

- Keep a pull request focused. One topic per PR.
- Describe what changed and how you checked it. Paste the command output if it
  helps the reviewer.
- Link the issue it closes.
- CI runs typecheck, build, tests and the site build. All must pass.
- A maintainer reviews within a few days. Reviewers check correctness,
  honesty of claims, safety and tests.

## Commit messages

Use short imperative subjects, for example:

```text
scan: add rule for DNS exfiltration
tasks: add git task for recovering a deleted branch
site: fix leaderboard filter state on reload
docs: explain the no-clear-effect verdict
```

## Code of conduct

By taking part you agree to follow the [Code of Conduct](./CODE_OF_CONDUCT.md).
Report unacceptable behavior to conduct@skillproof.dev.

## Security

Do not open a public issue for a vulnerability. Follow
[SECURITY.md](./SECURITY.md).
