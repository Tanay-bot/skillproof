---
title: "Check a Claude Code skill"
description: "Use the claude-code adapter: requirements, the exact command Skillproof runs, what it measures, and how to fix common problems."
section: "Platforms"
order: 1
---

# Check a Claude Code skill

`claude-code` is the default adapter. It runs the Claude Code CLI in headless
mode inside a fresh sandbox for every run.

## What you need

| Item | Value |
|---|---|
| Adapter id | `claude-code` |
| Binary | `claude` |
| Install the CLI | `npm install -g @anthropic-ai/claude-code` |
| API key | `ANTHROPIC_API_KEY` |
| Skill folder (with-skill runs) | `.claude/skills/<skill-name>/SKILL.md` |

Check that the adapter is ready:

```bash
npx @tanay-bot/skillproof adapters
```

## Run a check

```bash
export ANTHROPIC_API_KEY="your-key"
npx @tanay-bot/skillproof check owner/skill
# The default adapter is claude-code. These are equivalent:
npx @tanay-bot/skillproof check owner/skill --adapter claude-code --runs 3
```

Pick a model explicitly when you want a pinned comparison:

```bash
npx @tanay-bot/skillproof check owner/skill --adapter claude-code --model sonnet --runs 10
```

Without `--model`, Skillproof does not pass a model flag. The CLI uses its own
default.

## The command Skillproof runs

Inside the sandbox workspace, on every run:

```bash
claude -p "<task prompt>" \
  --output-format json \
  --permission-mode bypassPermissions \
  --max-turns <limits.steps> \
  [--model <model>]
```

- The **with-skill** runs have the skill copied to
  `.claude/skills/<skill-name>/`. The **without-skill** runs do not.
- `--permission-mode bypassPermissions` lets the agent edit files and run
  commands unattended. This is why every run gets its own throwaway sandbox.
  Never use that mode on your own machine outside a sandbox.
- `--max-turns` comes from the task's `limits.steps`.
- Only `ANTHROPIC_API_KEY` is passed to the agent process. The task's
  `setup.sh` and `check.sh` never see it.

## What Skillproof measures

| Metric | Source in the JSON output |
|---|---|
| Input tokens | `usage.input_tokens` plus reported cache tokens |
| Output tokens | `usage.output_tokens` |
| Steps | `num_turns` |
| Estimated cost | `total_cost_usd` (the CLI's own estimate, not a bill) |
| Log | The final `result` text |

The pass/fail result does **not** come from the agent's own message. After
the agent finishes, Skillproof runs the task's `check.sh`. Exit code 0 is a
pass.

## Notes and limits

- Claude Code has no general `--cwd` flag for `-p`. Skillproof starts the
  process with the sandbox workspace as the working directory.
- Do not use bare mode; it skips project skill discovery.
- The CLI needs network access to reach the API. The sandbox still blocks
  access to your real home folder and real keys by placing the run in a fresh
  workspace with a scrubbed environment. Use Docker (`--sandbox docker`) when
  you want a strong boundary.
- If the agent stops because it hit `--max-turns`, the run is recorded as a
  failed run (`timedOut` is false, the log shows why).

## Troubleshooting

| Message | Fix |
|---|---|
| Adapter not installed | Run `npm install -g @anthropic-ai/claude-code`, then `claude --version`. |
| Missing `ANTHROPIC_API_KEY` | Export the key in the shell that runs `skillproof check`. |
| Runs fail with permission errors | Make sure you did not remove the sandbox wrapper. Skillproof handles permissions itself. |
| Every run fails | Try the task manually with `--verbose` and read the run log in `--json` output or on the result page. |

## Next

- [How the A/B test works](./how-it-works.md)
- [How the score is computed](./scoring.md)
- [Check a Codex skill](./codex.md)
