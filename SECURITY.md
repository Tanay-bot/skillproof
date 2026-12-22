# Security Policy

Skillproof reads, scans and runs untrusted agent skills. We take security
problems in Skillproof itself seriously.

## Supported versions

| Version | Supported |
|---|---|
| 0.1.x | Yes (current pre-release line) |
| Older | No |

## Reporting a vulnerability

Please report vulnerabilities **privately**. Do not open a public issue, pull
request or discussion for a security problem.

- Preferred: use GitHub private vulnerability reporting on this repository
  (**Security** tab → **Report a vulnerability**).
- Or email: security@skillproof.dev

Include:

1. A short description of the problem and its impact.
2. Steps to reproduce, or a small proof of concept.
3. Affected version or commit, operating system and Node.js version.
4. The sandbox in use (Docker or local) and the adapter, if relevant.
5. Any suggested fix.

Please remove real API keys, tokens and personal data from reports.

## What to expect

- We aim to acknowledge a report within 5 business days.
- We aim to give a first assessment within 10 business days.
- We will keep you updated while we work on a fix.
- With your permission, we will credit you in the release notes when the fix
  ships.

## In scope

- The scanner, the runner, the sandbox providers and the adapters.
- The CLI, the result validator and the static site generator.
- GitHub Actions workflows in this repository.
- Ways to escape the sandbox, read host secrets, tamper with checks, or make a
  result claim more than the data supports.

## Out of scope

- **Third-party skills.** If you find a malicious or unsafe skill, report it
  to its author and its platform. A Skillproof result with a HIGH risk flag or
  a cheat attempt is a signal, not a takedown.
- **The agent CLIs themselves.** Report bugs in Claude Code, Codex, Cursor or
  OpenCode to their vendors.
- **Model behavior.** Prompt-injection or safety issues in the model are not
  Skillproof vulnerabilities.
- **Missing hardening that is documented as a limit.** The local sandbox is
  documented as best effort. Docker is the strong boundary. See
  [docs/security.md](./docs/security.md).

## Safe harbor

We will not pursue or support legal action against researchers who report
security problems in good faith under this policy, avoid privacy violations
and data destruction, and do not exploit a finding beyond what is needed to
demonstrate it.
