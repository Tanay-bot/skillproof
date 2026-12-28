# Discord and Slack messages

Keep it short and honest. Two or three sentences, one link. Post once per
server, in the channel that allows tools and launches. Read the pinned rules
first. If there is a `#showcase` or `#tools` channel, use it.

## Template A - short (default)

```text
We built Skillproof, an open-source A/B tester and trust badge for agent
skills: it runs a skill with and without it on real tasks and prints Impact,
Cost and Risk with a 95% interval, plus an offline safety scan.

Try it on a skill: npx @tanay-bot/skillproof check owner/skill (or
npx @tanay-bot/skillproof scan ./my-skill offline, no key). Feedback welcome:
https://github.com/Tanay-bot/skillproof

Note: the preview leaderboard rows are from the offline simulator and marked
"demo"; real results replace them.
```

## Template B - for skill author channels

```text
If you maintain a skill: Skillproof checks whether it actually helps. One
command runs an A/B test on your agent, prints a scorecard and gives you a
README badge that links to the raw runs.

  npx @tanay-bot/skillproof check ./my-skill --runs 10

It is v0.1 and free. I would love to see your scorecard and hear what the
card gets wrong: https://github.com/Tanay-bot/skillproof
```

## Template C - for local-model / tooling channels

```text
Open-source A/B runner for agent skills. scan is fully offline (no key),
results are plain JSON with a published schema, and the site is static with
no backend. Adapters: Claude Code, Codex, Cursor, OpenCode, plus an offline
simulator for demos.

  npx @tanay-bot/skillproof scan ./my-skill

Looking for feedback on the sandbox and risk rules:
https://github.com/Tanay-bot/skillproof
```

## Template D - one-liner reply (when someone asks "how do I know a skill is safe?")

```text
You can run a static risk scan offline before installing:
npx @tanay-bot/skillproof scan owner/skill. It reads the files without
running them and lists shell access, network calls, file writes and secret
reads. https://github.com/Tanay-bot/skillproof
```

## Where to post

- Agent Discords with a tools or showcase channel (Claude Code, Cursor,
  OpenCode and agent-builder servers you are already a member of).
- Skill author Slacks and community workspaces where you are active.
- Do not cold-DM members. Do not post the same message in five channels of
  the same server. Do not use `@everyone` or `@here`.
- Answer replies in the same channel for the rest of the day.

## Notes

- v0.1.0 is published on npm as `@tanay-bot/skillproof`
  (https://www.npmjs.com/package/@tanay-bot/skillproof). The commands in the
  templates work as written.
- Never paste simulated scorecard numbers as if they were a real skill's
  result.
