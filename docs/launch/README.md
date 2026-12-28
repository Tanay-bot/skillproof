# Skillproof Launch Kit

This folder turns the growth strategy into ready-to-use assets. Every file
here is written for copy-paste. Nothing here asks for upvotes or stars.

## Status: read this first

- **v0.1 code and site are built.** The CLI (`check`, `scan`, `adapters`),
  25 tasks, 4 real agent adapters, the offline simulator, scoring, the SVG
  badge, the static leaderboard and the docs pages exist in this repository.
- **The seeded leaderboard in the repo is preview data.** Those rows were
  produced with the offline `scripted` simulator (`engine.simulated: true`).
  They show the pipeline end to end. They are not measurements of real
  skills.
- **Real numbers need real runs.** Before any post uses a result (for example
  a "we tested 50 skills" headline), run real checks with your own agent CLI
  and API key:

  ```bash
  npm run seed -- --adapter claude-code --runs 10
  npm run site:build
  ```

  That replaces the preview rows in `data/results/` and `site/dist/`. Every
  result is tier `quick` (v0.1 has no certified tier yet).
- **Real runs cost real money.** N = 10 on 26 skills means about 26 x 5 tasks
  x 2 sides x 10 = 2,600 agent runs. Stage the work: `--runs 3 --limit 3` to
  test the flow, then `--only <owner/skill> --runs 10` for the skills you
  will feature. The seed script uses concurrency 1 for real adapters.
- **Real adapters were tested with stub executables, not live models.** No
  model API keys were used during the build. Run one real check yourself
  before launch day and keep the output.
- **Docker was not exercised on the build machine.** Runs used the local
  sandbox (with `sandbox-exec` on macOS). The Docker provider exists; test it
  once on a machine with a running Docker daemon and say so in the launch
  post.
- **v0.1.0 is published on npm** as `@tanay-bot/skillproof`:
  https://www.npmjs.com/package/@tanay-bot/skillproof. `npx @tanay-bot/skillproof`
  works from any folder. The unscoped name `skillproof` on npm belongs to
  another package, so always use the scoped name. Docs also keep the
  `node dist/cli/index.js` from-source path.

Replace every `[placeholder]` with a number from a real run before you post.

## Files in this kit

| File | Use |
|---|---|
| `hackernews.md` | Show HN title, body and first comment |
| `x-thread.md` | 9-post X thread |
| `reddit.md` | Drafts for r/ClaudeAI, r/LocalLLaMA and r/cursor |
| `discord-slack.md` | Short messages for Discords and Slacks |
| `newsletter-email.md` | Email to newsletter authors |
| `demo-video-script.md` | 60-second video script |
| `outreach-list-template.md` | 30-person outreach list template and warning note |
| `launch-day-checklist.md` | T-14 to T-0 checklist, coverage plan, metrics tracker |
| `post-launch-8-weeks.md` | Week-by-week plan after launch day |
| `content-calendar.md` | The 7 content pieces and the monthly report outline |

Assets live outside this folder: `README.md` (the repo product page),
`docs/assets/demo.gif` (30-second demo), `site/dist/` (leaderboard and result
pages), `docs/good-first-issues.md` (15 starter issues).

Live links: repo https://github.com/Tanay-bot/skillproof · site
https://tanay-bot.github.io/skillproof/ · npm
https://www.npmjs.com/package/@tanay-bot/skillproof · demo GIF
https://tanay-bot.github.io/skillproof/assets/demo.gif · result schema
https://tanay-bot.github.io/skillproof/schema/result.schema.json · good first
issues https://github.com/Tanay-bot/skillproof/issues?q=label%3A%22good+first+issue%22

## Timeline at a glance

| When | Focus | Main result |
|---|---|---|
| Week -2 to 0 | Publish v0.1, replace preview rows with real runs, prepare assets | Ready for 48 hours of attention |
| Launch day (Mon or Tue, 13:00-15:00 UTC) | HN, X, Reddit, Discord/Slack | Top 5 on HN, 800-1,500 stars, 100+ skills checked |
| Week 1-2 | Fix top complaints, invite 20 authors, open the leaderboard | First 100 badges |
| Week 3-4 | Ship v0.2 (community tasks), second launch, first monthly report | Second spike, first report |
| Week 5-8 | Platform guides, talk to 3 marketplaces, skill of the week | Search traffic, first partner |
| Month 3+ | Certified checks, CI gate, API | Default trust layer for skills |

North star: **badges in the wild**.

## Ground rules

1. Lead every post with the problem or the finding, not with the tool.
2. Say what is measured and what is simulated. Never round up, never call a
   simulated row a measurement.
3. Never ask for upvotes or stars. Ask people to check their own skill.
4. Answer every comment fast. Fix bugs in public and reply with the fix.
5. Do not post a result claim until a real run produced that result.

## Why the calendar looks the way it does

The growth strategy rests on third-party observations, not on our own data:
about 40% of a repo's stars arrive in its first days; one study of Hacker News
launches found a median gain of about 138 stars in 3 days, about 1.4 stars per
upvote in 48 hours, and 92% of the effect gone after 48 hours; posting between
12:00 and 17:00 UTC did best in that study, and the "Show HN" label gave no
measurable edge. Repeating a launch with a real new version works better than
one big launch. Treat those numbers as outside evidence and cite them as such
if you mention them in public.
