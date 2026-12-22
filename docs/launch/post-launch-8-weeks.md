# The first 8 weeks after launch

Launch day fades fast. The loops have to take over after the first 48 hours.
This plan follows the growth strategy. Each week has one job, a short list of
tasks, and a way to tell whether it worked.

## Week 1 - Make it stick

**Job:** turn launch-day attention into a working first check for a stranger.

- [ ] Collect every complaint from HN, X, Reddit, Discord and GitHub issues.
      Put them in one list. Pick the top 5 by frequency and pain.
- [ ] Fix the top 5. Ship a small release with clear notes. Reply in the
      original thread with the fix.
- [ ] Make sure every result page has a "Check your skill" button that goes
      to the quickstart. Verify it on a phone.
- [ ] Watch the first stranger checks. If someone's check fails, write down
      why. Fix the error message or the docs.
- [ ] Publish the follow-up post: "What we learned checking [N] skills"
      (only with real runs). Lead with the surprising finding. If the first
      run was 50 skills, this post can be "What we learned checking 200
      skills" once the count is real.
- [ ] Start the metrics sheet: stars at 48h and 7d, HN position, comments,
      skills checked by strangers, badges in the wild.

**Done when:** the top 5 complaints are closed, and a stranger can go from
the README to a scorecard in under 10 minutes without asking a question.

## Week 2 - Open the leaderboard

**Job:** get authors to wear the badge.

- [ ] Invite 20 known skill authors personally. Not a mass message. For each
      one: check their skill yourself first, send the result page, and ask
      what the scorecard gets wrong.
- [ ] Add or polish leaderboard categories and filters (v0.1 already has
      category, agent and risk filters; make sure the pages are linked from
      the docs and the README).
- [ ] Add a "Submit a skill" issue template flow so authors can ask for a
      public check without opening a PR. (The template exists in
      `.github/ISSUE_TEMPLATE/skill_submission.yml`; link it from the
      leaderboard page if it is not linked yet.)
- [ ] Add a "badges in the wild" section or page: every README that shows a
      badge. Ask authors before listing them.
- [ ] Fix the 3 most common scorecard questions from week 1 in the docs.

**Done when:** the first 100 badges exist in the wild, or you know exactly
why authors did not add one.

## Week 3-4 - Second launch with v0.2

**Job:** ship real new value, then launch again. Launching again with new
value is normal and works.

- [ ] Ship v0.2: community tasks. Authors submit tasks for their own skill or
      category. Publish the task contribution guide and review checklist.
- [ ] Review every submitted task for fairness: automated check, offline,
      no trivial pass, no leak of the reference solution.
- [ ] Write release notes that thank contributors by name.
- [ ] Second launch on Hacker News and X. Lead with what changed and what
      the new data shows, not "we launched again".
- [ ] Publish the first monthly report: the best skills, the worst risks, the
      trends. Use `content-calendar.md` for the outline. Real data only.
- [ ] Update the outreach list with a one-line note to the 10 people who
      engaged the first time.

**Done when:** v0.2 is live, the report is published, and the second spike
is measured against the first.

## Week 5-8 - Go where the users are

**Job:** turn search and platforms into steady traffic.

- [ ] Publish one guide per platform and promote it where that platform's
      users are: "How to check a Claude Code skill", "How to check a Codex
      skill", "How to check a Cursor skill", "How to check an OpenCode
      skill". Drafts already exist in `docs/claude-code.md`, `docs/codex.md`,
      `docs/cursor.md`, `docs/opencode.md`; make sure each one answers the
      real questions from issues and comments.
- [ ] Talk to 3 marketplaces or directories about showing the Skillproof
      score or badge next to a skill. Start with small, fast-moving ones.
      Offer the static JSON endpoints (`/data/index.json` and per-result
      `result.json`). Do not promise an API that does not exist yet.
- [ ] Start "Skill of the week" on X. One short post per week, driven by
      measured impact (not by stars). Ask the author if they want to be
      featured. No pay-to-play.
- [ ] Keep a weekly release rhythm: small fixes, clear notes, contributor
      wall updated.
- [ ] Keep 10+ good first issues open and labeled. Thank every contributor
      in the README and the release notes.

**Done when:** search traffic shows up in referrals, at least one platform
lists or links the score, and the weekly checks are growing without a launch
spike.

## Month 3 and later

- Certified checks (v0.3): N = 10, pinned model versions, signed result
  file, separate Certified badge.
- Conflicting skills (v0.4): test two skills installed together.
- CI gate (v0.5): `skillproof check --min-score 70` in a pull request.
- API: only after the format is stable and people trust it.

## Weekly scorecard (fill every Friday)

| Week | Stars | New stars | Skills checked | Repeat checks | Badges in the wild | Contributors | Top complaint | Shipped |
|---|---|---|---|---|---|---|---|---|
| 1 | | | | | | | | |
| 2 | | | | | | | | |
| 3 | | | | | | | | |
| 4 | | | | | | | | |
| 5 | | | | | | | | |
| 6 | | | | | | | | |
| 7 | | | | | | | | |
| 8 | | | | | | | | |

## What not to do

- Do not ask for stars or upvotes. Ask people to check their skill.
- Do not overclaim. "Verified" must mean something reproducible. One
  inflated badge destroys trust.
- Do not grade with a rubric only. The A/B test is the reason the project
  exists.
- Do not launch an empty or simulated leaderboard as if it were real.
- Do not wait for perfect. Ship small, fix in public, launch again.
