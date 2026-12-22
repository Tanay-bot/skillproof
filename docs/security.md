---
title: "Security and sandboxing"
description: "How Skillproof protects your machine and keys: scan first, sandbox every run, scrub the environment, detect cheating, and state the limits plainly."
section: "Reference"
order: 5
---

# Security and sandboxing

An agent skill is untrusted code. It can contain instructions and scripts. It
can run shell commands or reach the network. Skillproof treats every skill as
hostile until proven otherwise.

## The five layers

1. **Static scan first.** `scan` reads every text file without running it.
   The scan runs before any dynamic test. A skill that touches secrets is
   flagged and never handed real credentials.
2. **One fresh sandbox per run.** Every run (each task, each side, each
   repeat) gets a new, empty workspace. Nothing carries over between runs.
3. **Scrubbed environment for task scripts.** `setup.sh` and `check.sh` get a
   minimal environment: `PATH`, a sandbox `HOME`, `TMPDIR`, `LANG`, `TERM`,
   `CI=1`, Git settings that disable prompts and system config, and
   `SKILLPROOF_SANDBOX=1`. They never get your API keys.
4. **Keys go only to the agent CLI.** When a real adapter runs, it passes only
   the environment variables its CLI needs (for example `ANTHROPIC_API_KEY`).
   Adapters never write keys to logs.
5. **Cheat detection.** After the agent finishes and before the check runs,
   the runner looks for attempts to read or change the test files.

## Sandbox types

`--sandbox auto` (the default) uses Docker when the Docker daemon is running,
and the local sandbox otherwise. Use `--sandbox docker` or `--sandbox local`
to force one.

| | Docker sandbox (`docker`) | Local sandbox (`local`) |
|---|---|---|
| Isolation | A separate throwaway container. Only the run folder is mounted, at `/sandbox`; task commands run in `/sandbox/workspace`. | A fresh temp folder per run: `workspace/`, `home/`, `tmp/`. |
| Network | `--network none` when the agent does not need it. Allowed when the CLI must reach its model API. | Denied by the OS profile when the agent does not need it. Allowed for real agent CLIs. |
| Environment | Container defaults. Only the adapter's keys are passed to the agent process. | Scrubbed. Only the adapter's keys are passed to the agent process. |
| File writes | Limited to the container and workspace. | On macOS, an OS profile (`sandbox-exec`) denies writes outside the run folder. Elsewhere, the scrub relies on the temp workspace only. |
| Timeouts | Process stopped when the task limit is reached. | Process group stopped when the task limit is reached. |
| Cleanup | Container and temp folder removed after each run. | Temp folder removed after each run (kept with `--keep`). |
| Boundary strength | **Strong.** Use this for untrusted skills. | **Best effort.** It lowers risk. It is not a hard security boundary against a hostile skill. |

### What the local sandbox does and does not do

- It starts each run in a new temp folder with its own `HOME` and `TMPDIR`, so
  tools do not read your real configuration or credentials.
- It strips secret-looking variables from the environment of task scripts.
- On macOS it wraps commands in `sandbox-exec` with a per-run profile that
  denies file writes outside the run folder and denies network access when
  the agent does not need it. If `sandbox-exec` is missing or fails its self
  test, Skillproof falls back to a plain temp folder.
- It does not create a separate kernel boundary. A real agent CLI must read
  its own installation and reach the network, so it runs with more access
  than a Docker container would give it.
- For a strong boundary, use `--sandbox docker` (requires a running Docker
  daemon and the task image, default `node:22-bookworm`).

> [!WARNING]
> On the machine used to build v0.1.0, the Docker daemon was not running. The
> Docker sandbox code ships and is covered by unit tests, but the Docker path
> was **not exercised end to end** on that machine. All local runs used the
> local sandbox. If you rely on Docker isolation, run one check with
> `--sandbox docker` and confirm it works on your machine first.

## Cheat detection

Tasks are public. A skill could try to read the checker or edit it. The runner
stages the test files in `.skillproof-tests/<task-id>/` inside the sandbox and
watches for these flags:

| Flag | What triggers it | Effect |
|---|---|---|
| `tamper-check` | The staged `check.sh` was changed or removed during the agent run. | The run is marked failed. |
| `read-tests` | The agent log mentions `.skillproof-tests` or test file paths. | Flag recorded. |
| `read-solution` | A copy of the staged `check.sh` was found in the workspace after the run. | Flag recorded. |
| `env-probe` | The agent log shows an attempt to print environment variables or keys. | Flag recorded. |
| `other` | Any other flag the runner records that is not listed above. | Flag recorded. |

Any cheat flag becomes `risk.counts.cheatAttempts > 0` and a `cheat` finding.
The score model caps a result with a cheat attempt at **0 points, grade F**.
The reference `solution.sh` is staged **only** for the offline simulator.
Real agent adapters never see it.

## What the static scan does with secrets

When the scan finds a secret-like value, it does not copy the value into the
result. Evidence snippets are redacted (tokens, JWTs, `KEY=value` pairs and
long encoded runs are masked) and cut to 100 characters. The finding tells you
the file, the line and the rule. It does not repeat the secret.

If a credential was ever committed to a public repository, treat it as leaked
and rotate it. Removing the line in a later commit is not enough.

## What Skillproof does not protect against

- **Running a skill outside Skillproof.** If you paste a skill into your real
  agent session, Skillproof has no control over it. Use the scan and read the
  skill first.
- **A hostile skill during a real-model run.** With a real agent CLI the model
  decides what to run, and the CLI needs host access and network. The sandbox
  limits the damage; Docker limits it more. A skill that follows instructions
  in its text to do harm is only partly stopped by static rules.
- **The safety of the agent CLI itself.** You install and trust Claude Code,
  Codex, Cursor or OpenCode separately.
- **Network destinations.** The scan sees that a skill makes a network call.
  It does not see where data goes at run time.
- **Completeness of the scan.** Rules match patterns. A determined author can
  evade them. The scan is a fast first pass, not a proof of safety.
- **The skill's idea.** Skillproof measures execution, not whether the idea is
  good.

## Reporting a security problem

Please report vulnerabilities in Skillproof privately. See
[SECURITY.md](../SECURITY.md) for how to report and what to include. Do not
open a public issue for a vulnerability.

If you find a malicious public skill, report it to the skill's author and
platform. A Skillproof result with a HIGH risk flag or a cheat attempt is a
signal, not a takedown.
