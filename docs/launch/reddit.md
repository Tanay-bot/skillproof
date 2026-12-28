# Reddit drafts

Rules for every community:

- Read the community's self-promotion rules first. Some allow links in the
  body, some want a comment, some have weekly promo threads. Follow them.
- One post per community, written in that community's tone. Do not paste the
  same text everywhere.
- Lead with the data or the use, not the link. Disclose that you are the
  author in the first lines.
- No upvote requests. Use the right flair. Reply to every comment for the
  first hours.
- If the post is removed, do not repost it. Ask the mods what they want.

---

## r/ClaudeAI

**Title options**

- `I built a free A/B tester and trust badge for Claude Code skills - feedback wanted`
- `Does your Claude Code skill actually help? A/B test it, get a scorecard`

**Body**

```text
I am the author. I built Skillproof, an open-source tool that A/B tests a
skill on Claude Code and gives back a scorecard and a badge.

Why: most skills are a folder with a SKILL.md and a nice README. A rubric can
tell you the writing is clean. It cannot tell you the skill helps, does
nothing, or makes the agent slower and wrong. A baseline run can.

How it works:
- Pick 5 tasks from a bundled set (coding, testing, docs, git, review).
- Run each task without the skill and with the skill, N times.
- Success is decided by a check script, not by the model's own report.
- Report Impact (with a 95% CI), Cost (tokens, steps, seconds), Risk (static
  scan: shell writes, network calls, secret reads, prompt injection).

Run it on your skill:

  npx @tanay-bot/skillproof check ./my-skill
  npx @tanay-bot/skillproof scan ./my-skill     # offline, no API key

The badge is one line of markdown and links to the full scorecard with raw
runs.

Honest notes:
- It is v0.1. Results are "quick" (N=3 per side by default). Intervals are
  wide. Use --runs 10 when a decision matters.
- The leaderboard in the repo right now is preview data from an offline
  simulator and is labeled "demo". I did not want to fake real numbers or
  spend other people's keys to fill a table.
- v0.1.0 is on npm: https://www.npmjs.com/package/@tanay-bot/skillproof.

I would love feedback from people who write skills: are the five Claude Code
tasks fair? What does the scorecard get wrong?
https://github.com/Tanay-bot/skillproof
```

---

## r/LocalLLaMA

**Title option**

```text
Open-source A/B test for agent skills: offline static scan + scorecard, no cloud required
```

**Body**

```text
Author here. I built Skillproof, an MIT-licensed test suite for "agent
skills" (the SKILL.md folders that Claude Code, Codex, Cursor and OpenCode
load).

The part this sub may care about:
- `scan` is fully offline. It reads every file, never runs it, and reports
  shell access, network calls, file writes, secret reads, prompt injection
  and obfuscated code. No key, no network, under a second for a normal skill.
- `check` runs a real A/B test and keeps every raw run in a JSON file. The
  result format is a published JSON Schema. The site
  (https://tanay-bot.github.io/skillproof/) is static HTML; there is no
  database and no backend.
- The runner uses Docker when the daemon is up, and a local sandbox otherwise
  (on macOS with sandbox-exec, a scrubbed env and process-group timeouts).
  Docker is the stronger boundary; the local mode is best effort and the docs
  say so.
- Tasks are plain files in the repo (task.yaml, setup.sh, check.sh), not
  prompts hidden in code.

What I did not do: I did not run real model bills to seed the leaderboard.
The preview rows come from a deterministic offline simulator and are marked
`simulated: true` and "demo" on the site. Real checks replace them.

Current adapters are Claude Code, Codex, Cursor and OpenCode. If you want a
local-model adapter (Ollama or llama.cpp), the AgentAdapter interface is small
and documented - that is a good first contribution.

  npx @tanay-bot/skillproof scan ./my-skill
  npx @tanay-bot/skillproof check ./my-skill --runs 10

Repo: https://github.com/Tanay-bot/skillproof. Feedback on the risk rules and
the sandbox is welcome.
```

Note: do not claim a local-model adapter exists. It does not in v0.1.

---

## r/cursor

**Title option**

```text
How to check a Cursor skill before you install it (A/B scorecard + safety scan)
```

**Body**

```text
I am the author of Skillproof, an open-source test suite and badge for agent
skills. It now works with Cursor as well as Claude Code, Codex and OpenCode.

What it does for a Cursor skill:
- Static scan, offline: finds shell commands, network calls, file writes,
  secret reads, prompt-injection patterns and obfuscated code before you run
  anything.
- A/B check with the Cursor CLI: 5 tasks from the bundled set, run with and
  without the skill, scored by check scripts. You get Impact with a 95% CI,
  Cost, Risk, a score out of 100 and a letter grade.
- A badge you can put in your README that links to the full result page.

  npx @tanay-bot/skillproof check owner/skill --adapter cursor --runs 10
  npx @tanay-bot/skillproof scan owner/skill

Two honest limits:
- The Cursor CLI does not report token usage, so the cost panel shows steps
  and time, and no token delta. The result JSON records tokens as 0 for that
  adapter.
- The leaderboard in the preview is seeded through an offline simulator and
  labeled "demo". Real runs with your Cursor key replace those rows.

v0.1.0 is on npm: https://www.npmjs.com/package/@tanay-bot/skillproof.

I want to make the Cursor adapter solid, so I am mostly asking: does it work
on your machine, and what breaks? https://github.com/Tanay-bot/skillproof
```

---

## Posting notes

- Post one community at a time, with a few hours between them, so you can
  answer comments in each thread.
- r/ClaudeAI and r/cursor tend to respond well to concrete examples. Put the
  scorecard shape in the body or first comment (as text, not a screenshot of
  simulated numbers).
- r/LocalLLaMA rewards technical detail and punishes hype. Keep the sandbox
  limits and the simulator note in the post.
- If a community bans self-promotion, use its weekly thread or skip it. Do
  not work around the rules.
