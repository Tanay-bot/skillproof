# Hacker News (Show HN)

## Before you post

- Run the final real checks first. The body below uses `[placeholders]` for
  every number that must come from a real run.
- Do not use the result title unless a real run on 50 popular skills supports
  it, with the raw results linked.
- Post on a Monday or Tuesday, between 13:00 and 15:00 UTC. Avoid US holidays
  and big AI conference days.
- Submit as a Show HN text post. Put the repo link in the body. Put the demo
  GIF link in the body as well (HN text posts do not show images inline).
- Never ask for upvotes. Not in the post, not in comments, not in DMs.
- Stay at the keyboard for 6 hours after posting. Answer every comment early
  and often.

## Title options

**Option A - tool statement (use this for the v0.1 launch):**

```text
Show HN: Skillproof – an A/B test and trust badge for AI agent skills
```

**Option B - result title (use ONLY after real runs on 50 popular skills):**

```text
Show HN: We tested 50 popular AI agent skills – many do nothing
```

Replace the second half with the real finding. For example: "We tested 50
popular AI agent skills – [N] had no clear effect." Link the raw results. If
the real data does not support a strong claim, use Option A.

## Post body (copy and edit)

```text
Skillproof is a test suite and trust badge for AI agent skills: one command
runs an A/B test on your agent, then prints a scorecard and gives you a badge.

npx @tanay-bot/skillproof check owner/skill

The problem: the skills market is large and unverified. Over 1.45 million
skills are listed across marketplaces, only about 11,870 have any grade, the
median score is 63 out of 100, and only 1% earn an A. About 62% of skill repos
can run shell commands or reach the network. Stars tell you who markets best,
not what works.

How it works:
1. Take a real task from a bundled set (25 tasks now: 5 each for coding,
   testing, docs, git and review).
2. Run it without the skill. Record success, tokens, steps and time.
3. Run it with the skill. Record the same numbers.
4. Repeat N times (default 3 per side, 10 with --runs 10).
5. Report the difference, with a 95% confidence interval.

Every check returns three things:
- Impact: success difference in percentage points, with a CI. If the interval
  includes zero, the result is "no clear effect" and we say so.
- Cost: tokens, steps and seconds per task.
- Risk: an offline static scan for shell access, network calls, file writes,
  secret reads, prompt-injection patterns and obfuscated code.

Those three make a 0-100 score and a letter grade. No measured impact cannot
score high. HIGH risk is capped at 49. A skill that harms the agent cannot
pass. The raw runs are always in the JSON, so anyone can recompute the score.

What is ready today: the CLI (check, scan, adapters), 25 tasks, four adapters
(Claude Code, Codex, Cursor, OpenCode), an offline scan with no key, the SVG
badge, and a static leaderboard and result pages.

What is not ready, plainly:
- This is v0.1. On npm: https://www.npmjs.com/package/@tanay-bot/skillproof.
  No accounts.
  Every result is "quick"; the certified tier is planned for v0.3.
- The result I link today is from a real run: [owner/skill, date, model,
  scorecard summary]. The preview leaderboard rows are from an offline
  simulator and are labeled "demo" on the site. Do not read them as
  measurements.
- Each result is a snapshot: one model, one task set, one sandbox, one day.
  That is why every badge shows a date.
- With N = 3 per side, intervals are wide. Real gains need N = 10 to show up
  clearly.
- I built this. The method is public, the tasks are plain files in the repo,
  and the score formula is documented.

Live site: https://tanay-bot.github.io/skillproof/
Demo GIF: https://tanay-bot.github.io/skillproof/assets/demo.gif
Repo: https://github.com/Tanay-bot/skillproof
Result format (JSON Schema): https://tanay-bot.github.io/skillproof/schema/result.schema.json

I would like feedback on three things: the A/B method, the bundled tasks,
and the risk rules. What would make the scorecard trustworthy to you?
```

## First comment (post it yourself right after submitting)

```text
Author here. A few notes I expect people will ask about.

Why A/B and not a rubric? A rubric reads the markdown and scores style. It
cannot see a placebo skill (long, well written, changes nothing) or active
harm (clean file, slower or wrong agent). We still use a model as a helper for
open-ended edge cases, never as the only judge.

How do I stop authors from gaming the tests? The tasks live in the open, so
gaming is visible. Hidden holdout tasks and cheat flags (reading the test
files, editing check.sh) are part of the design; the runner already flags
test tampering. [Mention what is implemented vs planned: certified tier and
holdout tasks are v0.3.]

What does a run cost? scan is free and offline. A basic check makes small
runs: 5 tasks x 2 sides x 3 runs = 30 agent runs. With --runs 10 it is 100.

Why is there no star or install count on the leaderboard? Because stars
measure marketing. The leaderboard sorts by measured Impact.

Known limits right now: [list the one or two you care most about, for
example: Docker sandbox path not yet tested on a host with a running daemon;
Cursor CLI does not report token usage, so the cost panel shows no token
delta for that adapter.]

I will be here for the next 6 hours. Happy to answer anything about the
statistics, the sandbox, or the task design.
```

## While the post is live

- Reply to every comment. Early, specific replies help the thread more than
  anything else.
- If someone reports a bug: reproduce it, fix it, reply with the commit and
  the new output. A fast public fix is good marketing.
- If someone's skill scores badly: ask which category they expected, check
  whether the automatic category matched, and offer `--category` and
  `--runs 10`.
- Do not argue about the score. Point to the raw runs and the formula.
- Keep a simple log: time, position, comments, stars, skills checked. The
  tracker is in `launch-day-checklist.md`.
