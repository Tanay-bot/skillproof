---
title: "Check a Cursor skill"
description: "Use the cursor adapter: requirements, the exact command Skillproof runs, what Cursor reports, and known limits."
section: "Platforms"
order: 3
---

# Check a Cursor skill

The `cursor` adapter runs the Cursor CLI in print mode inside a sandbox.

## What you need

| Item | Value |
|---|---|
| Adapter id | `cursor` |
| Binary | `agent` (the legacy alias `cursor-agent` also works) |
| Install the CLI | `curl https://cursor.com/install -fsS \| bash` |
| API key | `CURSOR_API_KEY` |
| Skill folder (with-skill runs) | `.cursor/skills/<skill-name>/SKILL.md` |

There is no official npm package for the Cursor CLI. Use the official
installer above. Then check what Skillproof found:

```bash
npx @tanay-bot/skillproof adapters
```

## Run a check

```bash
export CURSOR_API_KEY="your-key"
npx @tanay-bot/skillproof check owner/skill --adapter cursor
npx @tanay-bot/skillproof check owner/skill --adapter cursor --model <model> --runs 10
```

Skillproof looks for `agent` first and then `cursor-agent` on your `PATH`.
Cursor also reads skills from compatibility folders such as `.agents/skills/`
and `.claude/skills/`. Skillproof installs the skill in
`.cursor/skills/<skill-name>/` for the with-skill runs only.

## The command Skillproof runs

```bash
agent -p "<task prompt>" \
  --output-format json \
  --force \
  --trust \
  --workspace . \
  [--model <model>]
```

- `-p` prints one result and exits.
- `--output-format json` returns one JSON object for the run.
- `--force` allows file edits and commands without prompts in the sandbox.
- `--trust` trusts the workspace for headless mode.
- `--workspace .` points at the sandbox workspace.
- Only `CURSOR_API_KEY` is passed to the agent process. `setup.sh` and
  `check.sh` never see it.

## What Skillproof measures

| Metric | Source |
|---|---|
| Pass or fail | The task's `check.sh` exit code (not the agent message) |
| Log | `result` text from the JSON output |
| Steps | Optional fallback; the CLI JSON does not report a turn count |
| Tokens | Not reported by the Cursor CLI JSON output as of December 2026 |
| Cost | Not reported |

**Token data is not available for Cursor runs.** When both sides report zero
tokens, the token change is stored as `null` ("not available") and does not
add a cost penalty. Steps and seconds are still shown when the adapter can
measure them. Read the Cost line with that in mind: a Cursor check compares
success and time, not token spend.

## Notes and limits

- **Name changes.** In January 2026 Cursor made `agent` the primary CLI name
  and kept `cursor-agent` as an alias. In November 2026 Cursor became Grok
  Build, with a new `grok` terminal CLI. This adapter targets `agent` and
  `cursor-agent`. If your install only provides `grok`, the adapter reports
  that the CLI is not installed. Install the Cursor CLI or use another
  adapter.
- **No max-turn flag.** The task time limit is enforced by the sandbox. The
  step limit is advisory for Cursor.
- Use Docker for a strong boundary. The agent needs network access for the
  model API.

## Troubleshooting

| Message | Fix |
|---|---|
| Adapter not installed | Install the CLI with the official installer, then run `agent --version`. |
| Missing `CURSOR_API_KEY` | Export the key in the shell that runs the check. |
| `--force` is refused | Your team or admin policy blocks "Run Everything". Use a personal API key or a different agent adapter. |
| Cost line looks empty | Expected: Cursor does not report tokens. Use Claude Code, Codex or OpenCode when token cost matters. |

## Next

- [Check a Codex skill](./codex.md)
- [Check an OpenCode skill](./opencode.md)
- [How the score is computed](./scoring.md)
