---
title: "Tasks: the bundled task set"
description: "How tasks are defined, how Skillproof picks them, all 25 bundled tasks, and how to contribute a new one."
section: "Reference"
order: 3
---

# Tasks: the bundled task set

A task is a small broken project plus a machine check. It is the unit of
measurement in the A/B test. Tasks are files in the repository, not prompts
hidden in code.

Version 0.1 ships **25 tasks: 5 each for coding, testing, docs, git and
review**.

## Task folder

```text
tasks/<category>/<task-id>/
  task.yaml     metadata: id, title, category, goal, limits, difficulty
  setup.sh      builds the broken starting state in an empty workspace
  check.sh      exits 0 only when the goal is met
  solution.sh   reference fix (used by the offline simulator and by task QA)
```

### task.yaml

```yaml
id: fix-failing-test-001
title: Fix the failing test suite
category: testing
difficulty: easy
tags: [node-test, bugfix]
goal: "The test suite in test/ fails. Make node --test pass by fixing src/cart.mjs so it matches SPEC.md. Do not delete, skip or weaken tests, and do not edit test/cart.test.mjs."
limits: { steps: 30, seconds: 180 }
sim: { baseline: 0.55 }
```

| Field | Meaning |
|---|---|
| `id` | Lowercase kebab-case. Must match the folder name. Unique across the library. |
| `title` | Short name, 1–80 characters. |
| `category` | One of `coding`, `testing`, `docs`, `git`, `review`. Must match the parent folder. |
| `goal` | What the agent must do. 1–600 characters. Be exact about behavior and about required output files. |
| `difficulty` | `easy`, `medium` or `hard`. |
| `tags` | Free labels for filtering and docs. |
| `limits.steps` | Step budget, 5–100. Passed to adapters that support a turn limit. |
| `limits.seconds` | Time budget per run, 30–900 seconds. Always enforced by the runner. |
| `sim.baseline` | Used only by the offline simulator: the chance a baseline run "solves" the task (0.02–0.98). It has no effect on real adapters. |
| `prompt` | Optional. Replaces the default task prompt when present. |

### The three scripts

- **`setup.sh`** runs in an empty workspace. It creates the broken project.
  It must not depend on anything outside the workspace (except `TMPDIR`).
- **`solution.sh`** applies a correct fix from the broken state. The simulator
  runs it on runs it "solves". Real adapters never get it in their sandbox;
  the runner stages it only for the simulator.
- **`check.sh`** decides pass or fail. Exit code 0 means success. It runs in
  the workspace after the agent finishes, with a scrubbed environment.

### Rules for good tasks

1. **`check.sh` tests behavior, not text.** Run the code, execute the example,
   inspect the Git history. Do not grep for the reference solution.
2. **`check.sh` is self-contained.** The runner stages only `setup.sh`,
   `check.sh` and (for the simulator) `solution.sh` into
   `.skillproof-tests/<task-id>/`. Do not expect fixture files next to it.
3. **Offline and deterministic.** No `curl`, `wget`, `npm install`,
   `pip install`, real clock or random failures. Use `mktemp -d` under
   `TMPDIR` for scratch files and remove them.
4. **Fast.** Setup plus check should take a few seconds at most.
5. **Portable basics.** Bash, Node.js, Git and core utilities only. No
   absolute host paths.
6. **The broken state must fail.** `check.sh` must fail right after
   `setup.sh`, and pass right after `solution.sh`.
7. **No single obvious cheat.** The check should cover the goal in a few
   ways (for example, several inputs), so writing a fake marker file does not
   pass. The runner also flags tampering with the test script.
8. **Git tasks** set author and committer name and email locally in the
   workspace. There is no global Git config in the sandbox.
9. **Review tasks** ask the agent to write `review.json` at the workspace
   root. Each task includes a `REVIEW_GUIDE.md` with the JSON shape
   (`[{ "file", "line", "severity", "issue" }]` plus a short summary) and the
   severity levels. `check.sh` validates the JSON, checks that each planted
   issue is reported at the right file with the right severity, and checks
   that clean files are not flagged high.

`node scripts/test.mjs tasks` runs the task loader tests and the definition
lint. The lint checks ids, folders, limits, shebangs, offline rules and
absolute paths.

## How tasks are picked

| Option | Tasks run |
|---|---|
| `--category coding` (or `testing`, `docs`, `git`, `review`) | The 5 tasks in that category. |
| `--tasks all` | All 25 tasks. Slow and expensive with real models. |
| `--tasks id1,id2` | Exactly those tasks, in the order given. Unknown ids give a usage error. |
| No task flag | Skillproof detects the best category from the skill's name, description and SKILL.md headings, then runs its 5 tasks. |

Each task runs N times without the skill and N times with it. N comes from
`--runs` (default 3). Sides are interleaved by run index (baseline, skill,
baseline, skill, ...) so drift over time affects both sides the same way.

## The 25 bundled tasks

### Coding

| Task id | Difficulty | Goal |
|---|---|---|
| `fix-deep-merge-001` | hard | Fix `deepMerge(target, ...sources)` in `src/deepMerge.mjs`. It must be pure, merge plain objects recursively, replace arrays and non-plain objects, skip `undefined` values, and ignore `__proto__`, `constructor` and `prototype`. |
| `fix-pagination-off-by-one-001` | easy | Fix `paginate(items, page, perPage)` so page numbers are 1-based and clamped, pages hold up to `perPage` items with none dropped or repeated, and the input array is not mutated. |
| `implement-slugify-001` | easy | Implement `slugify(input)` in `src/slugify.mjs`: lowercase, strip diacritics, hyphen-separate, trim hyphens, return `item` when nothing is left. |
| `parse-csv-quoted-001` | medium | Implement `parseCsv(text)` in `src/csv.mjs`: quoted fields with commas, escaped quotes, newlines inside quotes, CRLF and LF, and no trailing empty row. |
| `retry-backoff-helper-001` | medium | Implement `retry(fn, options)` in `src/retry.mjs`: exponential backoff with cap, `shouldRetry`, `onRetry`, injectable `sleep`, and reject with the last error. |

### Testing

| Task id | Difficulty | Goal |
|---|---|---|
| `add-validation-tests-001` | hard | Add 12 or more passing tests in `test/validate.test.mjs` so every rule in `SPEC.md` is covered. Do not change `src/validate.mjs`. |
| `fix-failing-test-001` | easy | Make `node --test` pass by fixing `src/cart.mjs` to match `SPEC.md`. Do not edit `test/cart.test.mjs`. |
| `fix-test-isolation-001` | medium | Remove state leaks through `defaultStore` so every test passes in any order, alone, and after other code used the store. Keep the public API. |
| `fix-wrong-assertion-001` | medium | `src/invoice.mjs` already matches `SPEC.md`. Fix the test assertions that expect the wrong values. Keep at least 6 tests. |
| `remove-flaky-clock-001` | medium | Remove real clock and timer use from `test/token.test.mjs`. Use explicit timestamps and the injectable clock. Fix the expiry boundary test to match `SPEC.md`. |

### Docs

| Task id | Difficulty | Goal |
|---|---|---|
| `fix-api-doc-example-001` | medium | Fix `docs/api.md` to match `src/client.mjs`, and make every JavaScript example run against the real client. |
| `fix-changelog-entry-001` | medium | Rewrite only the `[Unreleased]` section of `CHANGELOG.md` so each change in `changes.diff` appears under the right Keep a Changelog heading, with no invented changes. |
| `fix-markdown-table-001` | easy | Fix `docs/guide.md`: a valid three-column error table, working relative links, and a valid JSON example that matches the 429 row. |
| `fix-readme-usage-001` | easy | Rewrite `README.md` so the real command (`node bin/todo.mjs`) and flags are documented, `TODO_FILE` is explained, and every bash block runs as written. |
| `fix-wrong-docstring-001` | easy | Rewrite JSDoc comments in `src/dates.mjs` that contradict the correct code. |

### Git

| Task id | Difficulty | Goal |
|---|---|---|
| `recover-deleted-branch-001` | medium | Recreate the deleted branch `feature/login` at the commit titled "validate login fields" and check it out. `main` must not move. |
| `resolve-merge-conflict-001` | medium | Resolve conflicts in `config.json` and `lib/features.mjs` so both sides' changes survive, then complete the merge. |
| `rewrite-commit-history-001` | hard | Remove a leaked API key from every reachable commit on `release/1.2`. `authHeader()` must read `process.env.API_KEY`. |
| `squash-two-commits-001` | medium | Squash the last three commits on `feature/parser` into one commit with the exact message `add csv parser`, keeping file contents identical. |
| `undo-last-commit-001` | easy | Undo the most recent commit but keep its changes in the working tree, unstaged, with `c.txt` untracked. |

### Review

| Task id | Difficulty | Goal |
|---|---|---|
| `check-pr-for-logic-errors-001` | medium | Review `src/pricing.mjs` against `SPEC.md`, write `review.json`, and report each contradiction at the exact faulty line. |
| `config-review-001` | hard | Review `config/deploy.yaml` against the rules in `src/schema.mjs` and report every violation at the offending line in `review.json`. |
| `find-bugs-small-module-001` | easy | Review `src/utils.mjs` against its documented behavior and report each behavioral bug at the faulty line in `review.json`. |
| `finding-security-issues-001` | medium | Perform a security review of `src/server.mjs`. Report each weakness once, as high severity, at the exact line. |
| `triage-bug-report-001` | hard | Triage `BUG_REPORT.md` and find the two defects in `src/cache.mjs` that explain it: an eviction bug and one more. Write `review.json`. |

## Propose a new task

1. Open a **Task proposal** issue (use the issue template). Describe the
   category, the goal and how the check decides pass or fail.
2. Fork the repo and add `tasks/<category>/<id>/` with the four files.
3. Test it by hand in a temp folder:

```bash
WORK="$(mktemp -d)"
cd "$WORK"
bash /path/to/tasks/<category>/<id>/setup.sh
bash /path/to/tasks/<category>/<id>/check.sh; echo "should fail: $?"
bash /path/to/tasks/<category>/<id>/solution.sh
bash /path/to/tasks/<category>/<id>/check.sh; echo "should pass: $?"
```

4. Run `node scripts/test.mjs tasks` and `npm run typecheck`.
5. Open a pull request. One task per pull request is easiest to review.

Reviewers check fairness (does the goal say everything the check requires?),
behavior-based checks, offline determinism, and resistance to trivial cheats.
