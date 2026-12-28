# Skillproof Roadmap

The plan is simple: make Skillproof the default place to check an AI agent
skill. The badge does the marketing. The leaderboard does the search. Honest
data does the talking.

Status as of December 2026. Version numbers follow the project spec.

## v0.1 — One command, one scorecard, one badge (current)

v0.1 ships when:

- [x] `npx @tanay-bot/skillproof check owner/skill` works on a real public skill and
      prints the scorecard.
- [x] `scan` works offline with no API key.
- [x] The bundled task set has at least 5 tasks across coding, testing and
      docs, each with an automated check. (It has 25: 5 for each of coding,
      testing, docs, git and review.)
- [x] Four real agent adapters ship: Claude Code, Codex, Cursor and OpenCode
      (two were required). They are tested with stub executables; real model
      runs need your API keys.
- [x] The badge SVG renders and links to the full result page.
- [x] The leaderboard lists at least 20 checked skills, ranked by Impact.
      (The launch preview uses 24 or more real public skills; see the data
      note below.)
- [x] The README has a 30-second demo GIF and a one-line install command.
- [x] A stranger can run a check on their own skill in under 10 minutes.

Data note: the preview leaderboard and sample results that ship with the
repository were produced with the offline `scripted` simulator, because no
model API keys were used during the build. Every simulated result is marked
`engine.simulated: true`, gets a `demo` badge segment and shows a notice. Real
runs (`npm run seed -- --adapter claude-code`) replace the preview rows.

## v0.2 — Community tasks

Authors submit tasks for their own skill. A task set per category grows the
coverage. Reviews keep tests fair.

- Task contribution guide and review checklist.
- Category packs beyond the 5 bundled tasks per category.
- Task versioning so old results stay comparable.
- A public "task of the week" in the changelog.

## v0.3 — Certified checks

N = 10 runs per side, pinned model versions, a signed result file, and a
**Certified** badge. This is the trust tier platforms can rely on.

- Pinned model versions recorded in the result.
- Signed result files (public key in the repository).
- Hidden holdout tasks to detect overfitting.
- "Certified" appears only when every rule holds. No inflated badges.

## v0.4 — Conflicting skills

Test two skills installed together. Report when they fight: duplicate
instructions, broken precedence, wasted tokens. This is a pain point no one
measures today.

## v0.5 — CI gate

```bash
skillproof check --min-score 70
```

Run it in a pull request and fail the build when a skill regresses. This is
how teams adopt Skillproof.

## Later — API

Let marketplaces call the check and read results. Only after the format is
stable and people trust it.

- Static JSON endpoints (already written for every result at build time).
- A hosted check API with queues, signed callbacks and rate limits.
- Marketplace badges with live "checked on" dates.

## Growth timeline (from the growth plan)

| When | Focus | Main result |
|---|---|---|
| Week -2 to 0 | Build, seed 30 skills, launch assets | Ready for 48 hours of attention |
| Launch day | HN + X + Reddit + Discord, 13:00–15:00 UTC | Top 5 HN, 800–1,500 stars |
| Week 1–2 | Fix complaints, invite 20 authors, open leaderboard | First 100 badges |
| Week 3–4 | v0.2 + second launch | Second spike, first monthly report |
| Week 5–8 | Platform guides, marketplace talks | Search traffic, first partner |
| Month 3+ | Certified checks, CI gate, API | Default trust layer for skills |

North star: **badges in the wild**. Stars follow attention. Badges follow
value.

## How priorities are set

1. Honesty and safety of the measurement.
2. Whatever makes a stranger's first check work in under 10 minutes.
3. Contributions that make tasks and adapters more reliable.
4. Growth loops that follow from real value.

Have an idea? Open a
[feature request](https://github.com/Tanay-bot/skillproof/issues/new/choose)
or a discussion.
