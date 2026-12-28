---
title: "Check an OpenCode skill"
description: "Use the opencode adapter: requirements, the exact command Skillproof runs, how step events are parsed, and known limits."
section: "Platforms"
order: 4
---

# Check an OpenCode skill

The `opencode` adapter runs OpenCode in non-interactive mode with a private
server and reads its JSON event stream.

## What you need

| Item | Value |
|---|---|
| Adapter id | `opencode` |
| Binary | `opencode` |
| Install the CLI | `npm install -g @opencode/cli` |
| API key | A provider key, for example `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `OPENCODE_API_KEY` |
| Skill folder (with-skill runs) | `.opencode/skills/<skill-name>/SKILL.md` |

OpenCode is now V2. Current install docs use the `@opencode/cli` package.
Older V1 packages had other names. Run `opencode --version` after install,
then check the adapter:

```bash
npx @tanay-bot/skillproof adapters
```

## Run a check

```bash
export ANTHROPIC_API_KEY="your-key"
npx @tanay-bot/skillproof check owner/skill --adapter opencode
npx @tanay-bot/skillproof check owner/skill --adapter opencode --model anthropic/<model> --runs 10
```

OpenCode model names use the `provider/model` form (for example
`anthropic/claude-sonnet-4-5`). Without `--model`, OpenCode uses its own
configured default model.

## The command Skillproof runs

```bash
opencode run "<task prompt>" \
  --standalone \
  --dir . \
  --auto \
  --format json \
  [--model provider/model]
```

- `run` is the non-interactive command.
- `--standalone` starts a private server for this run. It sees the adapter's
  environment variables, including the API key. Without it, OpenCode may use
  a shared background server that does not have your key.
- `--auto` approves permissions that are not explicitly denied.
- `--format json` prints newline-delimited JSON events.
- `--dir .` points at the sandbox workspace.
- Skillproof passes the provider keys from your environment. `setup.sh` and
  `check.sh` never see them.

## What Skillproof measures

Skillproof reads the event stream and uses each `step_finish` event:

| Metric | Source |
|---|---|
| Input tokens | `part.tokens.input` plus cache read and cache write tokens |
| Output tokens | `part.tokens.output` plus `part.tokens.reasoning` |
| Steps | Number of `step_finish` events |
| Cost | Sum of `part.cost` |
| Log | Text events and errors |

The event schema comes from the current OpenCode source and tests. It is not
yet a formally published contract. If a future OpenCode version changes the
events, update the adapter and its tests.

The pass/fail result comes from the task's `check.sh`.

## Notes and limits

- **Provider keys.** OpenCode talks to the provider you configure. Set the key
  for that provider in the shell. If no provider key is found, the adapter
  reports what is missing.
- **No max-turn flag.** OpenCode agent configuration has a `steps` setting,
  but the CLI has no max-turn flag. The task time limit is enforced by the
  sandbox. The step limit is advisory for OpenCode.
- Use Docker for a strong boundary. The agent needs network access for the
  model API.

## Troubleshooting

| Message | Fix |
|---|---|
| Adapter not installed | `npm install -g @opencode/cli`, then `opencode --version`. |
| Missing provider key | Export the key for your provider, or set `OPENCODE_API_KEY` for the OpenCode Console. |
| Zero tokens recorded | Your OpenCode version may print a different event format. Update the CLI and open an issue with a sample event (remove secrets first). |
| Runs hang | Make sure the adapter passes `--standalone`. Update OpenCode to the latest V2 release. |

## Next

- [Check a Cursor skill](./cursor.md)
- [Check a Claude Code skill](./claude-code.md)
- [How the score is computed](./scoring.md)
