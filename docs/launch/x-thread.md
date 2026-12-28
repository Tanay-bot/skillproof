# X thread (9 posts)

Rules: lead with the problem, not the tool. No hype words ("revolutionary",
"game-changer", "10x"). One idea per post. Attach `docs/assets/demo.gif` to
post 1 or post 4. Post as a reply chain, one post at a time. Do not ask for
likes or reposts; ask people to check their own skill.

Use `[placeholders]` only after real runs. If a post needs a number we do not
have yet, publish the version without the claim instead.

---

**Post 1 (problem)**

```text
A skill is a claim. Your agent loads a folder with a markdown file and some
scripts, and suddenly it is "better at X".

Nobody checks the claim.

1.45M skills listed. ~11,870 graded. Median score 63/100. Only 1% earn an A.
Stars measure marketing, not results.
```

**Post 2 (the gap)**

```text
A rubric reads the markdown and scores the style. That misses the two
failures that matter:

- Placebo skills: long, well written, delta of zero.
- Active harm: clean file, slower, costlier or wrong agent.

You only see both with a baseline run.
```

**Post 3 (the method)**

```text
So we test the agent itself. A/B:

1. Take a real task ("fix the failing test in this repo").
2. Run it without the skill. Record success, tokens, steps, time.
3. Run it with the skill. Record the same.
4. Repeat N times. Agents are noisy.
5. Report the difference with honest error bars.
```

**Post 4 (the scorecard)** - attach the demo GIF here too

```text
Every check returns the same three-part scorecard:

Impact: +18% task success, 95% CI [+6, +29], 20 runs
Cost: +22% tokens, +9% steps, +1.4s per task
Risk: LOW - 0 shell writes, 1 network call, 0 secrets read

Score: 82/100. Grade: A-.
```

**Post 5 (the rules)**

```text
The score has four rules, written down in public:

- No measured impact cannot score high, however clean the skill is.
- HIGH risk is capped, however effective the skill is.
- A skill that harms the agent cannot pass.
- Raw runs ship in the JSON, so anyone can recompute the score.

No black box.
```

**Post 6 (the badge)**

```text
The badge is one line of markdown. It shows the grade and the date.

[badge image]

It links to the full scorecard: Impact, Cost, Risk, the CI, and every raw run.
A result is a snapshot, so the badge carries its date.

One line of markdown. A reproducible command behind it.
```

**Post 7 (the command)**

```text
One command, no sign-up:

npx @tanay-bot/skillproof check owner/skill

Only want the safety scan? It runs offline, with no key:

npx @tanay-bot/skillproof scan ./my-skill

v0.1.1 is on npm: https://www.npmjs.com/package/@tanay-bot/skillproof
```

**Post 8 (the leaderboard)**

```text
Every checked skill gets a static page, ranked by measured Impact. Not by
stars. Not by installs.

Filters: category, agent, risk level.
Raw runs on every page.

The leaderboard in this preview is seeded with real public skills through an
offline simulator and labeled "demo". Real checks replace the rows.
https://tanay-bot.github.io/skillproof/leaderboard/
```

**Post 9 (caveats + ask)**

```text
What is honest about v0.1:

- Every result is "quick" (N=3 per side by default). Wide intervals are
  normal. Use --runs 10 when it matters.
- A result covers one model, one task set, one sandbox, one day.
- 25 tasks today: coding, testing, docs, git, review.

Does your skill pass? Check it, then tell us what the card gets wrong.
https://github.com/Tanay-bot/skillproof
```

---

## Posting notes

- Post 6: `[badge image]` means attach a picture of a badge from a real run.
  Do not use a simulated demo badge.
- If you have no real result yet, skip the specific numbers in post 4 and
  show the shape of the scorecard from `docs/quickstart.md`, marked as an
  example. Never present simulated numbers as a real skill's result.
- Keep the thread to 9 posts. Longer threads lose people.
- Reply to every reply for the first hours. If someone posts their scorecard,
  quote-post it with their permission or reply with a note about the CI.
- Do not buy promotion. Do not ask for reposts.
