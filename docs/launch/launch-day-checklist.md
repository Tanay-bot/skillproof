# Launch-day checklist

Repo: https://github.com/Tanay-bot/skillproof · Live site:
https://tanay-bot.github.io/skillproof/ · npm:
https://www.npmjs.com/package/@tanay-bot/skillproof · Demo GIF:
https://tanay-bot.github.io/skillproof/assets/demo.gif · Result schema:
https://tanay-bot.github.io/skillproof/schema/result.schema.json

Launch window: Monday or Tuesday, 13:00-15:00 UTC. Avoid US holidays and big
AI conference days. Why: the launch window is short. One study of Hacker
News launches found that 92% of the star effect is gone in 48 hours. Most
stars arrive in the first days.

## T-14 to T-1

### Product and proof

- [x] Publish v0.1.0 to npm as `@tanay-bot/skillproof` (done; the package sets
      public access): https://www.npmjs.com/package/@tanay-bot/skillproof
- [ ] Run one real check per adapter on a real public skill. Save the JSON
      and the scorecard text: `--adapter claude-code`, `codex`, `cursor`,
      `opencode`.
- [ ] Test the Docker sandbox once on a machine with a running daemon, or
      state in the post that only the local sandbox was tested.
- [ ] Replace the preview rows with real runs if you have the keys for it:
      `npm run seed -- --adapter claude-code --runs 10 && npm run site:build`.
      If you do not: keep the "demo" labels, keep the notice on the site, and
      say "preview data from an offline simulator" in the post.
- [ ] Budget the real runs first. One skill at N = 10 with 5 tasks is 100
      agent runs. Use `--runs 3 --limit 3` to test the flow, then
      `--only <owner/skill> --runs 10` for the skills you will feature.
- [ ] Check the top 50 most popular skills with real runs (or the subset you
      can afford). Save the numbers. Write down 3 findings, including any
      negative ones ("no clear effect" is a finding).
- [ ] Verify the leaderboard has at least 20 rows before launch. Never launch
      an empty table.
- [ ] Re-check the README first screen: name, one line, GIF, one command.

### Assets

- [ ] README has the 30-second GIF (`docs/assets/demo.gif`), one-line
      command, scorecard sample and the honest data note.
- [ ] GIF regenerated from the final seeded result:
      `npx tsx scripts/demo-gif.ts --result data/results/<owner>__<slug>.json`
- [ ] 60-second video from `demo-video-script.md`.
- [ ] "How it works" page live (`/docs/how-it-works/`), quickstart live
      (`/docs/quickstart/`), scoring live (`/docs/scoring/`), method page
      live (`/method/`).
- [ ] 10+ good first issues open and labeled
      ([15 open](https://github.com/Tanay-bot/skillproof/issues?q=label%3A%22good+first+issue%22),
      `docs/good-first-issues.md`).
- [ ] Issue templates, PR template, CONTRIBUTING, CODE_OF_CONDUCT, LICENSE,
      ROADMAP public.

### Reach

- [ ] Outreach list of 30 people filled (`outreach-list-template.md`).
- [ ] Launch posts ready: HN (`hackernews.md`), X thread (`x-thread.md`),
      Reddit x3 (`reddit.md`), Discord/Slack (`discord-slack.md`).
- [ ] Newsletter email ready (`newsletter-email.md`).
- [ ] Every `[placeholder]` replaced with a real number, or the claim
      removed.
- [ ] One-day-before note sent to the 30 people.

## T-0 (launch day)

All times UTC. Be at the keyboard from 12:30 to 19:00.

- [ ] 12:30 - Final smoke test: site loads, leaderboard filters work, one
      badge SVG loads, one result page loads, repo is public.
- [ ] 13:00 - Post Hacker News (Show HN text post). Post your first comment
      right away.
- [ ] 13:20 - Post the X thread. Attach the GIF.
- [ ] 13:45 - Post Reddit #1 (r/ClaudeAI). Answer comments.
- [ ] 14:30 - Post Reddit #2 (r/LocalLLaMA).
- [ ] 15:15 - Post Reddit #3 (r/cursor).
- [ ] During the afternoon - Post the short message in the Discords and
      Slacks where tools are allowed (one channel per server).
- [ ] Send the newsletter email to the short list (5-10 writers).
- [ ] Log the metrics every hour in the tracker below.

## Launch-day rules

- **No upvote requests.** Not in the post, not in comments, not in DMs. It
  backfires and can get a post removed.
- **Answer every comment fast** for the first 6 hours. Early replies keep
  the post visible.
- **Bug-response rule:** when someone reports a bug, reproduce it, fix it,
  reply with the commit and the corrected output, then note it in the
  changelog. A fast public fix is good marketing.
- **Score complaints:** ask which category they expected. Check whether the
  automatic category fit. Suggest `--category` and `--runs 10`. Never argue.
- **Do not delete critical comments.** Reply with data or accept the point.
- **Do not add new claims in the heat of the thread.** If you have not
  measured it, do not say it.

## Metrics tracker

Copy this table and fill one row per hour from 13:00 UTC.

| Hour (UTC) | Stars (total) | Stars this hour | HN position | HN comments | Skills checked | Badges in the wild | Notes |
|---|---|---|---|---|---|---|---|
| 13:00 | | | | | | | HN + X posted |
| 14:00 | | | | | | | |
| 15:00 | | | | | | | |
| 16:00 | | | | | | | |
| 17:00 | | | | | | | |
| 18:00 | | | | | | | |
| 19:00 | | | | | | | |
| +24h | | | | | | | |
| +48h | | | | | | | |
| +7d | | | | | | | |

## Targets

These targets come from the growth plan. They are goals, not promises.

| Metric | 48-hour target |
|---|---|
| Hacker News position | Top 5 |
| Stars | 800-1,500 |
| Skills checked by strangers | 100+ |

## What we watch after launch day

- **Launch health:** stars at 48 hours and 7 days, HN position and comment
  count, skills checked by strangers in week 1.
- **Loop health (more important):** badges in the wild, checks per week and
  repeat checks, leaderboard pages indexed, contributors per month, authors
  who check again after a fix.

North star: **badges in the wild**. Stars follow attention; badges follow
value.
