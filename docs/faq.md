---
title: "FAQ"
description: "Honest answers to common questions about the A/B method, scores, costs, the simulator, sandboxes, CI and the roadmap."
section: "Reference"
order: 6
---

# FAQ

### Why A/B testing instead of a rubric?

A rubric reads the markdown and scores style. An A/B test measures outcomes:
did the agent do better on real tasks? Rubrics miss placebo skills (well
written, zero effect) and active harm (clean looking, slower or wrong). See
[How Skillproof works](./how-it-works.md).

### Why does the leaderboard not use stars or install counts?

Stars and installs are inputs anyone can buy or fake. Skillproof ranks by
measured Impact: the success difference on real tasks, with its interval.
Stars measure marketing. They do not tell you what works.

### What does "no clear effect" mean?

The 95% confidence interval on the success difference includes zero, or the
gain is smaller than 1 point. It does not mean the skill is useless. It means
these runs do not prove a difference. More runs (`--runs 10`) narrow the
interval. A better matching task category can help too.

### Why is my score low even though the skill is clean?

Impact is worth up to 60 points, and it needs a measured gain. A skill with
no clear effect gets 0 impact points, so its raw score is at most 40. Cost
and risk cannot lift a skill without evidence of effect. This is the first
rule of the score.

### How many runs should I use?

The default is 3 runs per side per task (30 runs total with 5 tasks). That is
enough for a quick look and it is cheap. Use `--runs 10` (100 runs total)
when the decision matters. Wider intervals are the honest cost of few runs.

### Does a check cost money?

`scan` is free and offline: no model calls. `check` with a real adapter calls
the model for every run, so it uses your API quota. The offline `scripted`
adapter costs nothing and calls no model, but its results are simulated.

### Can I try it without an API key?

Yes, for the pipeline: `npx @tanay-bot/skillproof check ./my-skill --adapter scripted`.
Every output is marked as a simulated run and is not a measurement of your
skill. `npx @tanay-bot/skillproof scan ./my-skill` runs fully offline on the real files.

### Can authors game the tests?

Tasks are public, so any gaming is visible. Tasks check behavior, not text,
and the runner flags test tampering and test reads. A cheat attempt caps the
score at 0. Hidden holdout tasks are planned for the certified tier (v0.3).

### Is Skillproof free?

Yes. The core is open source under the MIT license. The leaderboard and the
raw data are public. There is no account, no login and no payment in v0.1.

### What is the difference between "quick" and "certified"?

Every v0.1 result has tier `quick`. The `certified` tier is planned for v0.3:
N = 10 runs per side, pinned model versions, a signed result file and a
separate Certified badge. Using `--runs 10` today gives you more runs, not a
certified result.

### Why do some leaderboard rows say "simulated"?

The preview leaderboard is seeded with real public skills but the impact and
cost numbers come from the offline simulator, because no model API keys were
used to build it. Every simulated result has `engine.simulated: true`, a
"demo" badge segment, a notice on its page, and a banner on the leaderboard.
Run `npm run seed -- --adapter claude-code` with your own key to replace them
with real measurements.

### Does the badge prove the skill works?

No badge can prove that for all time. The badge shows a grade and a date. It
links to the scorecard with the raw runs, the model, the task set and the
interval, so anyone can re-check the claim. "Verified" means reproducible,
not guaranteed.

### Does it work in CI?

Not in v0.1. A CI gate (`skillproof check --min-score 70`) is planned for
v0.5. The repository includes an optional manual workflow that runs a deeper
check with 10 runs and uploads the result file.

### Is Docker required?

No. Docker is the strong sandbox. When the Docker daemon is not running,
`--sandbox auto` uses the local sandbox and says so. The local sandbox lowers
risk but is not a hard security boundary. Use Docker for untrusted skills.
See [Security](./security.md).

### Which agents are supported?

Claude Code, OpenAI Codex, Cursor CLI and OpenCode, plus the offline
simulator. Each adapter lives in `src/runner/adapters/` and follows one
interface, so new agents are easy to add. See the platform guides for
[Claude Code](./claude-code.md), [Codex](./codex.md),
[Cursor](./cursor.md) and [OpenCode](./opencode.md).

### Why does Cursor show no token numbers?

The Cursor CLI JSON output does not report token usage or a turn count as of
December 2026. Skillproof records tokens as 0 and marks token change as not
available instead of inventing a number. Use Claude Code, Codex or OpenCode
when token cost is important.

### Does Skillproof send my code anywhere?

The scan stays on your machine. A check downloads the skill from GitHub (or
reads your folder) and runs tasks locally. With a real adapter, the agent CLI
sends prompts and workspace content to its model provider under your account,
exactly as it would in normal use. The offline simulator sends nothing.

### Can I build on the result format?

Yes. The format is documented in [Result format](./result-format.md) and
defined by the JSON Schema. It is versioned and includes the raw runs.
Marketplace APIs are planned after the format proves stable.
