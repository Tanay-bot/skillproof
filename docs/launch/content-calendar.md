# Content calendar

Rule for every piece: **lead with a finding, not with our tool.** The tool is
the proof.

Live links: repo https://github.com/Tanay-bot/skillproof · site
https://tanay-bot.github.io/skillproof/ · demo GIF
https://tanay-bot.github.io/skillproof/assets/demo.gif · result schema
https://tanay-bot.github.io/skillproof/schema/result.schema.json

Each piece is made to be shared, not just read. If a piece cannot start with
a number or a surprising fact from real runs, wait until a real run gives it
one. Simulated preview data never appears in a post as a finding.

## The 7 pieces

| # | Piece | Format | Why it spreads | Status for v0.1 | Needs before publishing |
|---|---|---|---|---|---|
| 1 | "We tested the 50 most popular skills" | Blog post + HN post | Surprising numbers, useful to everyone | Not written. HN draft exists in `hackernews.md` | Real checks on the 50 most popular skills (or the number you actually ran), raw results linked, 3 findings written down |
| 2 | "The riskiest skills we found" | Blog post + X thread | Safety worries get attention | Not written. The offline `scan` makes it cheap to gather static data | Scan results for the sample (real scans are already possible offline); picks with the rule IDs and file evidence; no shaming, report patterns and fixes |
| 3 | Monthly leaderboard report | Blog post + X thread | Recurring, becomes expected | Template below | One month of real results; best skills, worst risks, trends |
| 4 | "Skill of the week" | X post | Short, positive, gives authors a reason to share | Not started | Real result with measured impact; author's permission; one honest line about the CI |
| 5 | "How to check a skill in 60 seconds" | Docs + GIF | Removes the first hurdle | Drafted in `docs/quickstart.md`; GIF in `docs/assets/demo.gif` | Publish docs page; regenerate GIF from a real or clearly labeled result; link from README first screen |
| 6 | Per-platform guides | Docs | Search traffic | Drafted in `docs/claude-code.md`, `docs/codex.md`, `docs/cursor.md`, `docs/opencode.md` | Answer real questions from issues; publish and link from the docs index |
| 7 | "Why stars don't predict quality" | Blog post (opinion backed by our data) | Strong opinion with evidence | Not written | Real data comparing stars and measured impact from our own results; no borrowed numbers presented as ours |

## Publishing order (suggested)

1. Piece 5 (quickstart + GIF) before launch. It removes the first hurdle.
2. Piece 6 (platform guides) before and during week 5-8.
3. Piece 1 and piece 2 after the first real batch of runs (week 1-2).
4. Piece 7 when you have enough real rows to show the pattern (week 3-4).
5. Piece 3 at the end of each month (first one in week 3-4).
6. Piece 4 weekly, starting when there is at least one real result that
   passes.

## Monthly report outline

Title: "Skillproof monthly report - [Month Year]"

1. **The headline number.** One sentence with the most interesting real
   result of the month: for example, "Of [N] skills checked this month,
   [X]% showed a clear positive effect."
2. **The best skills.** Top 5 by measured Impact. Name, category, delta with
   CI, score and grade, link to the result page. Say clearly that these are
   snapshots, with dates.
3. **The worst risks.** Patterns from the static scan, not a hit piece:
   which rule IDs fired most, examples of risky code shapes, and what to
   change. Do not name a small author's skill just to shame it; name the
   pattern and link the rule docs.
4. **What surprised us.** One or two findings, including negative ones: a
   popular skill with no clear effect, a small skill that wins, a cost that
   was higher than expected.
5. **Trends.** Changes since last month: checks, badges in the wild,
   categories, adapters, contributors.
6. **What we changed.** Releases, new tasks, new adapters, fixes from
   community reports.
7. **What is next.** The next version and what feedback we need.
8. **Method note.** One short paragraph: N runs per side, 95% Newcombe
   interval, raw runs in every result file. Simulated preview rows are
   labeled and are not counted in the report.

Repurpose: blog post on the site, an X thread (one post per section, lead
with the headline number), a Hacker News submission only if the headline is
strong enough to stand alone.

## Writing checklist for every post

- [ ] The first sentence is a finding or a concrete problem, not the product
      name.
- [ ] Every number has a source: a real run, a linked result page, or an
      external study named as external.
- [ ] No simulated number is presented as a measurement.
- [ ] The command is exact: `npx @tanay-bot/skillproof check owner/skill`
      (v0.1.0 is on npm as `@tanay-bot/skillproof`; the from-source path
      `node dist/cli/index.js check owner/skill` also works).
- [ ] The post says what is uncertain (CI width, N, one model, one day).
- [ ] There is one clear next step: check your skill, or read the raw runs.
- [ ] No emoji, no hype words, no fake urgency.
