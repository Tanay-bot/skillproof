---
title: "Check a Codex skill"
description: "Use the codex adapter: requirements, the exact command Skillproof runs, how JSON events are parsed, and known limits."
section: "Platforms"
order: 2
---

# Check a Codex skill

The `codex` adapter runs the OpenAI Codex CLI with `codex exec` and reads its
JSON event stream.

## What you need

| Item | Value |
|---|---|
| Adapter id | `codex` |
| Binary | `codex` |
| Install the CLI | `npm install -g @openai/codex` |
| API key | `CODEX_API_KEY` (or `OPENAI_API_KEY`) |
| Skill folder (with-skill runs) | `.agents/skills/<skill-name>/SKILL.md` |

```bash
npx @tanay-bot/skillproof adapters
```

## Run a check

```bash
export CODEX_API_KEY="your-key"
npx @tanay-bot/skillproof check owner/skill --adapter codex
npx @tanay-bot/skillproof check owner/skill --adapter codex --model <model> --runs 10
```

Codex looks for project skills in `.agents/skills/`. It searches from the
working directory up to the repository root. Skillproof installs the skill
there for the with-skill runs only.

## The command Skillproof runs

```bash
codex exec "<task prompt>" \
  --json \
  --cd . \
  --skip-git-repo-check \
  --sandbox workspace-write \
  --ask-for-approval never \
  [--model <model>]
```

- `--json` makes Codex print newline-delimited JSON (NDJSON) events.
- `--sandbox workspace-write` lets Codex edit the workspace without approval
  prompts. Do not use `--full-auto`; current Codex docs mark it as deprecated.
- `--skip-git-repo-check` lets a task run in a workspace that is not a Git
  repository.
- Only `CODEX_API_KEY` (and `OPENAI_API_KEY`, when set) is passed to the agent
  process. `setup.sh` and `check.sh` never see it.

## What Skillproof measures

Skillproof reads the NDJSON lines and sums the `usage` block from each
`turn.completed` event:

| Metric | Source |
|---|---|
| Input tokens | `input_tokens` (and `cached_input_tokens` when reported) |
| Output tokens | `output_tokens` (and `reasoning_output_tokens` when reported) |
| Steps | Count of completed agent items, such as command runs, file changes and MCP tool calls |
| Cost | Not reported by the Codex CLI; the result stores `costUsd: null` |
| Log | Assistant messages and errors from the event stream |

The pass/fail result comes from the task's `check.sh`, not from the agent's
last message.

## Notes and limits

- **No max-turn flag.** The Codex CLI has no `--max-turns` option. The task's
  time limit (`limits.seconds`) is still enforced, and the sandbox process
  group is stopped when time runs out. The step limit is advisory for Codex.
- **No cost field.** Codex JSON events do not include a cost. Token counts
  are still used for the Cost part of the score.
- **Workspace trust.** `codex exec` is designed for automation. If your Codex
  version asks for trust in a non-interactive run, update the CLI; the adapter
  passes `--skip-git-repo-check` and never prompts.
- Use Docker for a strong boundary. The agent needs network access for the
  model API.

## Troubleshooting

| Message | Fix |
|---|---|
| Adapter not installed | `npm install -g @openai/codex`, then `codex --version`. |
| Missing `CODEX_API_KEY` | Export `CODEX_API_KEY` (or `OPENAI_API_KEY`). |
| No events parsed | Run `codex exec --help` and check that your CLI version supports `--json`. Update the CLI. |
| Runs time out | Lower `--runs`, pick an easier task, or give the task more time in a custom task set. |

## Next

- [Check a Claude Code skill](./claude-code.md)
- [Check a Cursor skill](./cursor.md)
- [Check an OpenCode skill](./opencode.md)
