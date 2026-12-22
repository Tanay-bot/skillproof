---
title: "How Skillproof works"
description: "The A/B method in plain words: run a real task without the skill, run it with the skill, repeat, and report the difference with honest error bars."
section: "Start here"
order: 1
---

# How Skillproof works

A skill is a claim. Most skill folders say something like "this makes your
agent better at writing docs" or "this fixes failing tests faster". Skillproof
turns that sentence into a measurement.

Most grading today is a person or a model reading the markdown and scoring the
style. That is cheap. It does not answer the real question: **does my agent do
better with this skill?**

Skillproof runs an A/B test on the agent itself.

## The A/B test in five steps

1. **Take a real task.** For example: "make the test suite pass without
   deleting tests." A task is a small broken project with a machine check
   (`check.sh`) that decides pass or fail. No human is needed.
2. **Run without the skill.** The agent gets the task in a fresh sandbox.
   Skillproof records success, tokens, steps and time.
3. **Run with the skill.** The agent gets the same task, the same model and the
   same limits. The only difference is that the skill is installed in the
   sandbox.
4. **Repeat N times.** Agents are noisy. One run is an anecdote, not a result.
   The default is N = 3 runs per side for a quick check. Use `--runs 10` for a
   narrower interval.
5. **Report the difference, with error bars.** Skillproof shows the success
   rate for each side, the difference in percentage points, and a 95%
   confidence interval.

Only one thing differs between the two sides: the skill. The model, the task,
the check and the sandbox limits stay the same.

## The three-part scorecard

Every check returns the same shape:

| Part | Question it answers | Example line |
|---|---|---|
| **Impact** | Does the agent do better with it? | +18% task success, 95% CI [+6, +29], 20 runs |
| **Cost** | What does it take to get that gain? | +22% tokens, +9% steps, +1.4s per task |
| **Risk** | What can it do to my machine and data? | Static scan: 1 network call, 0 shell writes, 0 secrets read. Risk: LOW |

Then one headline number, the **Skillproof Score** (0 to 100), and a letter
grade on top. Badges need to be readable at a glance.

Four rules protect the score:

- A skill with no measured impact cannot score high, however clean it is.
- A skill with a HIGH risk flag is capped, however effective it is.
- A skill that harms the agent cannot pass.
- The raw numbers are always shown. The score never hides the data.

The [Scoring reference](./scoring.md) has every formula and cap.

## Why A/B and not a rubric

A rubric sees words. An A/B test sees outcomes. That difference catches two
failures that rubrics miss:

- **Placebo skills.** A long, well-written file that changes nothing. A rubric
  gives it a high style score. Its measured delta is zero.
- **Active harm.** A skill that looks clean but makes the agent slower,
  costlier or wrong. A rubric cannot see this. A baseline run can.

Model-based grading can still help with edge cases and open-ended answers. In
v0.1 Skillproof uses it **never as the only judge**. It does not use model
grading at all: success comes from `check.sh` exit codes, and "no clear
effect" is a valid result that Skillproof says out loud.

## What "no clear effect" means

Agents vary from run to run. If the 95% interval includes zero, Skillproof
reports **no clear effect**. This is not a failure of the tool. It is the
honest answer from the data. A common cause is a small number of runs.

More runs narrow the interval. If two skills have the same success rate, the
one that needs fewer tokens, fewer steps and less time gets the better score.

## What Skillproof does not judge

- **It does not judge the idea behind a skill.** It measures execution only.
- **It does not prove a skill is safe.** The static scan finds known risk
  patterns in the files. It does not run them. The A/B check runs the skill
  only inside a sandbox. Read [Security](./security.md) for the limits.
- **It does not promise tomorrow's result.** Every badge carries a date. A
  result is a snapshot of one model, one task set and one day.

## Next steps

- [Check your skill in 60 seconds](./quickstart.md)
- [How the score is computed](./scoring.md)
- [What the static scan finds](./scan-rules.md)
- [The bundled task set](./tasks.md)
