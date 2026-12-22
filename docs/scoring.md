---
title: "How the score is computed"
description: "The full scoring model v1.0: Wilson and Newcombe intervals, verdict rules, cost, components, caps, grade bands and how to recompute everything from raw runs."
section: "Reference"
order: 1
---

# How the score is computed

This page documents scoring model **v1.0**, the model used by every v0.1
result. The code lives in `src/score/`. Every result stores the raw runs, so
anyone can recompute the numbers and check them.

## 1. What counts as a run

Each task is run N times **without** the skill (baseline) and N times **with**
the skill. That gives 2 x N runs per task. With 5 tasks and N = 3, there are 15
runs per side.

A run succeeds (1) when `check.sh` exits 0, and fails (0) otherwise. The
agent's own message is never used to decide success.

All runs of one side are pooled across tasks: success rate = successes divided
by runs. This is the same as weighting each task by its number of runs.

## 2. Statistics

### Confidence intervals for one success rate: Wilson score interval

Skillproof does not use the textbook normal approximation, because it behaves
badly with small samples and rates near 0 or 1. It uses the **Wilson score
interval** for each side. For `s` successes in `n` runs, `p = s / n`, and
`z` the normal quantile for the confidence level (for 95%, `z = 1.95996`):

```text
center = (p + z² / (2n)) / (1 + z² / n)
half   = (z / (1 + z² / n)) · sqrt( p(1 − p) / n + z² / (4n²) )
interval = [center − half, center + half]
```

At the edges the interval is exact: 0 successes gives a lower bound of 0, and
n successes gives an upper bound of 1.

### Confidence interval for the difference: Newcombe method 10

The Impact number is the difference between two independent success rates:
`p1` (with the skill, `n1` runs) and `p0` (without the skill, `n0` runs).
`d = p1 − p0`.

Let `[l1, u1]` be the Wilson interval for the skill side and `[l0, u0]` the
Wilson interval for the baseline side. The **Newcombe (1998) hybrid score
interval, method 10**, is:

```text
lower = d − sqrt( (p1 − l1)² + (u0 − p0)² )
upper = d + sqrt( (u1 − p1)² + (p0 − l0)² )
```

Skillproof reports `d`, `lower` and `upper` in **percentage points (pp)**,
rounded to one decimal. The method name is stored in `impact.method` as
`Newcombe hybrid score interval (95%)`.

### Verdict

The verdict is decided on the rounded values, so the words always agree with
the numbers shown:

| Verdict | Rule |
|---|---|
| `helps` | `ciLowPp > 0` and `deltaPp >= 1` |
| `harms` | `ciHighPp < 0` and `deltaPp <= -1` |
| `no-clear-effect` | anything else |

`no-clear-effect` includes the case where the interval touches or contains
zero, and the case of a tiny gain under 1 point. It is a valid, honest result.

### Worked example

Baseline: 12 successes in 30 runs (`p0 = 0.400`). Skill: 20 successes in 30
runs (`p1 = 0.667`).

- Wilson interval, skill side: `[0.488, 0.808]`.
- Wilson interval, baseline side: `[0.246, 0.577]`.
- Difference: `d = 0.267` → **+26.7 pp**.
- Lower bound: `0.267 − sqrt((0.667 − 0.488)² + (0.577 − 0.400)²)` = 0.0152
  → **+1.5 pp**.
- Upper bound: `0.267 + sqrt((0.808 − 0.667)² + (0.400 − 0.246)²)` = 0.4756
  → **+47.6 pp**.
- The whole interval is above zero and the gain is at least 1 point, so the
  verdict is **helps**.

## 3. Cost

Cost compares the mean of each run metric on the two sides:

| Value | Formula | When unavailable |
|---|---|---|
| `tokensDeltaPct` | `(skill mean tokens − baseline mean tokens) / baseline mean tokens × 100` | `null` when baseline mean tokens is 0 |
| `stepsDeltaPct` | same formula for mean steps | `null` when baseline mean steps is 0 |
| `secondsDelta` | `skill mean seconds − baseline mean seconds` | `null` when either side has no runs |

Mean tokens = mean tokens in + mean tokens out. Means are rounded to one
decimal. A `null` counts as 0 in the cost penalty. For example, Cursor CLI
does not report tokens, so a Cursor check has `tokensDeltaPct: null` and no
token penalty.

## 4. The Skillproof Score

The score has three components. Their maximum is 100.

| Component | Points | Formula |
|---|---|---|
| **Impact** | 0–60 | verdict `helps` → `60 × min(deltaPp, 20) / 20`; otherwise 0 |
| **Cost** | 0–25 | `25 − min(25, 0.3 × max(0, tokensDeltaPct) + 0.25 × max(0, stepsDeltaPct) + 1.0 × max(0, secondsDelta))` |
| **Risk** | 0–15 | `LOW = 15`, `MEDIUM = 8`, `HIGH = 0` |

- A 20-point gain or more earns all 60 Impact points. There is no extra credit
  above 20 points.
- Cheaper, faster runs never earn bonus points above the 25 Cost points.
- `raw = impact + cost + risk` (unrounded). `total = round(raw)`.
- Then **every** matching cap applies; the lowest limit wins.

### Caps

| Cap code | Trigger | Limit | Consequence |
|---|---|---|---|
| `cheat-detected` | any finding with category `cheat`, or `risk.counts.cheatAttempts > 0` | 0 | Result is invalid. Grade F. |
| `harms-agent` | verdict `harms` | 20 | Grade F. A harmful skill can not pass. |
| `no-clear-effect` | verdict `no-clear-effect` | 54 | Grade D+ or lower. (Impact is already 0 here, so the raw score is at most 40.) |
| `high-risk` | `risk.level` is `HIGH` | 49 | Grade D or lower, however effective the skill is. |
| `medium-risk` | `risk.level` is `MEDIUM` | 79 | Grade B or lower. |

### Grade bands

| Grade | Score | Color |
|---|---|---|
| A+ | 95–100 | `#0B8F5A` |
| A | 90–94 | `#0B8F5A` |
| A- | 85–89 | `#0B8F5A` |
| B+ | 80–84 | `#1F5FBF` |
| B | 75–79 | `#1F5FBF` |
| B- | 70–74 | `#1F5FBF` |
| C+ | 65–69 | `#B45309` |
| C | 60–64 | `#B45309` |
| C- | 55–59 | `#B45309` |
| D+ | 50–54 | `#C2410C` |
| D | 40–49 | `#C2410C` |
| F | 0–39 | `#C0392B` |

### Worked example with the full sample result

`fixtures/sample-result.json` (simulated preview data, N = 10, 3 tasks):

- Impact: +26.7 pp, CI [+1.5, +47.6], verdict `helps` → `60 × 20 / 20` = **60**.
- Cost: +23.3% tokens, +8.7% steps, +3.4 s per task →
  `25 − (0.3 × 23.3 + 0.25 × 8.7 + 1.0 × 3.4)` = `25 − 12.565` = **12.4**.
- Risk: LOW → **15**.
- `raw = 60 + 12.4 + 15 = 87.4` → `total = 87` → **A-**. No caps apply.

Two more examples:

| Situation | Calculation | Result |
|---|---|---|
| Helps +18 pp, LOW risk, +22% tokens, +9% steps, +1.4 s | 54 + 14.8 + 15 = 83.8 | **84, B+** |
| No clear effect, LOW risk, no cost change | 0 + 25 + 15 = 40 | **40, D** |
| Helps +25 pp, LOW risk, but a HIGH risk finding | 60 + 25 + 0 = 85, capped at 49 | **49, D** |
| Harms −15 pp, LOW risk, no cost change | 0 + 25 + 15 = 40, capped at 20 | **20, F** |

## 5. Strengths and fixes

The scorecard also lists **strengths** and **fixes**. These are generated from
the same numbers, not from a model:

- Strengths cover a positive impact with its interval, low risk with its
  counts, and token, step or time savings.
- Fixes name concrete actions: trim the skill to cut tokens, add a worked
  example, run more runs, remove the code behind a dangerous finding, and so
  on. If a cheat attempt was found, the result is invalid and the fix says to
  remove the code that reads or changes the test files.

## 6. Recompute it yourself

Every result document stores each run in `runs` (task, side, run, success,
tokens in and out, steps, seconds, flags, log). A minimal check of the
headline number:

```js
import { readFileSync } from 'node:fs';
const result = JSON.parse(readFileSync('result.json', 'utf8'));
const rate = (side) => {
  const runs = result.runs.filter((r) => r.side === side);
  return runs.filter((r) => r.success).length / runs.length;
};
const deltaPp = (rate('skill') - rate('baseline')) * 100;
console.log('delta pp:', deltaPp.toFixed(1), 'reported:', result.impact.deltaPp);
```

The interval needs the two success counts and run counts, then the formulas
above. For a dependency-free implementation, reuse `src/score/stats.ts`.

## 7. Honest limits

- **A result is a snapshot.** It covers one model, one task set, one sandbox
  and one day. The badge shows the date for this reason.
- **Small N gives wide intervals.** With N = 3 per side and 5 tasks, a real
  gain must be large before the interval clears zero. Use `--runs 10` when a
  decision matters.
- **The interval covers run noise, not task choice.** If the bundled tasks do
  not match what the skill is for, the result describes the wrong job. Pick
  the category with `--category` if the automatic match is wrong.
- **The score is a summary, not the data.** Read the raw runs. They are always
  in the result file and on the result page.
