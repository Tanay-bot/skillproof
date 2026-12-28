# Skillproof — Design Direction

Read this before writing any HTML, CSS, SVG or CLI output. The goal: a site
and badge that feel like a precision instrument and a printed lab report — calm,
editorial, confident, and impossible to mistake for a generic AI template.

## 1. Concept: "The proof instrument"

- **Swiss editorial layout** (strong grid, hairline rules, big serif headlines,
  mono data labels) fused with a **measuring instrument** (rulers, tick marks,
  registration crosses, gauges, gauge needles).
- **Paper and ink.** Warm bone paper background, near-black ink type, one
  signal color (proof green) plus amber/red only for warnings and risk.
- **No**: purple/indigo gradients, glassmorphism, neon glow, dark-hero with
  gradient blobs, rounded cards everywhere, stock photos, emoji, generic icon
  grids, lorem ipsum, fake testimonials, fake logos.
- **Yes**: typographic hierarchy, real data, honest labels, visible provenance
  (dates, run counts, CIs), print-quality attention to detail.

## 2. Tokens

```css
/* light (default) */
--paper: #F4F1E8;        /* page background */
--paper-2: #EBE7DA;      /* alternate band */
--card: #FBF9F3;         /* raised paper */
--ink: #10151B;          /* primary text, rules */
--ink-2: #39434E;        /* secondary text */
--muted: #68737F;        /* tertiary text, captions */
--rule: #D6CFBF;         /* hairlines */
--signal: #0B8F5A;       /* proof green: positive impact, links, primary accents */
--signal-ink: #076B43;   /* proof green on paper for small text */
--signal-wash: #DCEFE4;  /* tint */
--amber: #B45309;
--amber-wash: #F6E7CE;
--red: #C0392B;
--red-wash: #F7DCD6;
--blue: #1F5FBF;

/* dark panels (terminal, footer, badge demos, docs code) */
--night: #0B0F14;
--night-2: #121821;
--night-rule: #232C38;
--night-text: #ECE7DA;
--night-muted: #93A0AE;
--night-signal: #2BD68F;

/* grade colors (badge + seal) */
A+/A/A-: #0B8F5A;  B+/B/B-: #1F5FBF;  C+/C/C-: #B45309;  D+/D: #C2410C;  F: #C0392B;
/* risk */
LOW: #0B8F5A;  MEDIUM: #B45309;  HIGH: #C0392B;
```

Radii: 0–4px for panels and buttons; pills (999px) only for tags/status.
Borders: 1px solid var(--rule) or var(--ink). Shadows: rare hard offset
(`box-shadow: 4px 4px 0 var(--ink)`) for primary buttons or callouts only.

## 3. Type

Self-host woff2 in `site/static/fonts/` (download from Google Fonts with a
modern UA; OFL licensed; keep `site/static/fonts/OFL.txt` with source URLs).
If download fails, fall back to the stacks below and continue.

- **Display**: `"Instrument Serif", "Iowan Old Style", Georgia, serif` — 400
  and italic. Headlines, grade seal letter, big numbers. Letter-spacing
  −0.01em, line-height 0.98–1.05.
- **Body/UI**: `"Inter", system-ui, -apple-system, "Segoe UI", sans-serif` —
  400, 500, 600, 700. Line-height 1.55.
- **Mono/data**: `"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace`
  — 400, 600, 700. Uppercase eyebrow labels: 11–12px, letter-spacing 0.14em.

Scale (fluid): h1 `clamp(2.6rem, 6.4vw, 5.4rem)`, h2 `clamp(1.9rem, 3.4vw, 3rem)`,
h3 `1.35rem`, body `1.0625rem`, small `0.875rem`, mono data `0.8125rem`.

## 4. Layout & motifs

- Content max-width 1200px, 24px side padding (16px on small screens).
  Docs: 3-column grid (sidebar 240px, article ≤ 760px, TOC 200px).
- Sections separated by generous space (`clamp(64px, 9vw, 128px)`) and hairline
  rules. Use an eyebrow label before every major section: `01 — THE PROBLEM`.
- **Ruler motif**: a 1px horizontal line with 5px minor / 10px major ticks
  (CSS repeating-linear-gradient or inline SVG) under section headers and in
  the hero. Subtle graph-paper grid in hero: `rgba(16,21,27,0.045)` 32px grid,
  masked to fade out.
- **Registration marks**: small `+` crosshairs at the corners of key panels
  (CSS pseudo-elements or SVG), ink at 100%, 10px size.
- Dark bands (`--night`) for: terminal, badge preview strip, footer, docs code
  blocks. Alternate paper / paper-2 bands to pace long pages.
- Never center long body text; hero may be left-aligned two-column on desktop,
  stacked on mobile.

## 5. Signature components

1. **Grade seal** (SVG, generated or inline): 104×104 square, 2px ink border,
   inner hairline inset 6px, grade letter in Instrument Serif ~54px, tiny mono
   caption `SCORE 89 · A-`? No: caption is `SKILLPROOF SCORE` + number below.
   Colored top-right notch in the grade color. For F/high-risk use grade color
   on the letter.
2. **Proof strip**: horizontal 0–100 ruler SVG (width 100%, height 44). Ticks
   every 5, labels at 0/25/50/75/100, colored track segments from grade colors
   (F <40, D 40–54, C 55–69, B 70–84, A 85–100) at 25% opacity, and a diamond
   marker with a vertical needle at the score. `role="img"` with descriptive
   `aria-label`.
3. **Impact plot**: axis 0–100% success; two rows: `without skill` (ink) and
   `with skill` (signal) as lollipops (dot at rate, 95% CI whisker capped),
   labels with values. Per-task mini bars in `tasks` section.
4. **CI bar** (leaderboard/result): centered zero line, bar from 0 to delta
   (signal if ≥ 0, red if < 0), 1px whisker for CI; scale −40…+40 pp, clipped
   with a note if outside. Text label always present.
5. **Risk pill**: mono uppercase, tinted background (`--signal-wash` /
   `--amber-wash` / `--red-wash`), text in matching dark color, dot marker.
   Include the risk summary next to it.
6. **Terminal**: `--night` panel, radius 4px, mono 13–14px, label bar with
   `zsh — skillproof` and copy button, prompt `$` in `--night-signal`,
   command in `--night-text`, comments in `--night-muted`.
7. **Buttons**: `.btn` primary = ink bg, paper text, mono uppercase 12px
   letter-spacing 0.1em, padding 14px 22px, arrow `→`; hover: translate −1px
   and hard shadow. Secondary = transparent, 1px ink border. Focus-visible:
   2px solid var(--signal) with 2px offset.
8. **Tags**: mono 11px uppercase pills, 1px border, transparent bg.
9. **Cards/ledgers**: flat paper cards with 1px rule, no radius beyond 4px;
   data tables with mono numerals (`font-variant-numeric: tabular-nums`).

## 6. Pages

All routes are static files under `site/dist/`. Templates use root-absolute
internal links (`/leaderboard/`, `/s/<owner>/<slug>/`, `/docs/<slug>/`,
`/method/`, `/badge/<owner>/<slug>.svg`, `/assets/...`). Base URL for external
links/JSON: `siteUrl()` from `src/core/config.ts`.

Subpath hosting: when `SKILLPROOF_SITE_URL` has a path (for example the GitHub
Pages URL `https://tanay-bot.github.io/skillproof/`), the generator derives
the base path and prefixes root-absolute URLs in every HTML page and in
`assets/site.css` after rendering. The client script reads the prefix from
`<meta name="skillproof-base">`. Stored badge and result-page links that point
at the default site URL (`SITE_URL/badge/...`, `SITE_URL/s/...`) are rebased
onto the built site in HTML and in the published `result.json` files, so a
custom domain or another origin gets working links. Canonical, Open Graph,
sitemap and robots URLs use the full site URL. At a domain root (for example
`https://skillproof.dev`) no prefix is added. The default `SITE_URL` is the
GitHub Pages URL `https://tanay-bot.github.io/skillproof`; the preview server
serves a subpath build under its prefix.

### `/` — Landing

1. Header: logo mark + `skillproof` wordmark; nav: Leaderboard, Method, Docs,
   GitHub; small `v0.1` tag; mobile: `<details>` menu.
2. Hero: eyebrow `OPEN SOURCE · AGENT SKILLS · V0.1`; H1: "A test suite and
   trust badge for AI agent skills." (display serif, "trust badge" in italic
   or underlined with green rule); sub: "Skillproof A/B tests any skill on
   real tasks, then hands you a scorecard and a badge you can wear."; command
   terminal `npx @tanay-bot/skillproof check owner/skill` with copy; buttons "Check your
   skill →" (`/docs/quickstart/`) and "See the leaderboard"
   (`/leaderboard/`). Right column (desktop): the demo GIF inside a terminal
   frame (`/assets/demo.gif`, fallback to a specimen scorecard if the GIF is
   absent at build time).
3. Specimen strip: a real (or sample) result as a wide instrument panel:
   grade seal, proof strip, headline delta, cost line, risk pill, link to the
   result page.
4. `01 — THE PROBLEM`: H2 "A skill is a box with a nice README." Five stat
   cells from the spec: 1.45M skills listed, 11,870 graded, 63/100 median
   score, 1% earn an A, 62% can run shell commands or reach the network. One
   honest paragraph on why stars do not predict quality.
5. `02 — THE METHOD`: H2 "A skill is a claim. We run the test." Four steps
   (Take a real task → Run without the skill → Run with the skill → Repeat N
   times and report the difference with honest error bars). Short note on
   placebos and active harm, and why rubrics miss them.
6. `03 — THE SCORECARD`: three columns Impact / Cost / Risk with the example
   lines from the spec; then the Skillproof Score rules (4 bullets from spec:
   no measured impact cannot score high; HIGH risk is capped; harm cannot pass;
   raw numbers always shown). Link to `/method/` and `/docs/scoring/`.
7. `04 — THE BADGE`: badge on light paper and on a GitHub-dark (#0D1117)
   card; one-line markdown snippet with copy; "one line of markdown, a
   reproducible command behind it".
8. `05 — THE LADDER`: top 5 rows from the leaderboard as a compact table +
   button "Open the full leaderboard".
9. Closing CTA band (dark or ink): "Check your skill in 60 seconds." command
   + button. Footer: links (Docs, Method, Leaderboard, GitHub, Contributing,
   License MIT), tagline, "Measure, do not judge." and data provenance note
   (simulated rows labeled if present).

### `/leaderboard/` — The Index

- Eyebrow `THE INDEX`, H1 "The leaderboard", deck: "Ranked by measured
  impact, not by stars. Every row links to the raw runs." If any result is
  simulated, show a notice bar: "Preview data: N of M rows were produced with
  the offline simulator (no model calls). Real checks replace them." If all
  real, no notice.
- Stat strip: skills checked, categories, median score, share with clear
  positive impact, total runs, last updated (date).
- Controls: search input (name/owner), category chips (All + 5), selects for
  agent and risk, sort select (Impact [default], Score, Cost, Newest). Sync to
  URL query (`?q=&category=&agent=&risk=&sort=`). Client-side vanilla JS from
  embedded JSON; no-JS fallback: full table rendered server-side in default
  order.
- Table columns: `#` rank, Skill (name + owner/repo + description snippet),
  Category tag, Impact (CI bar + `+27 pp`), Score (number + grade), Risk pill,
  Checked date. Rows are links (entire row clickable via JS + anchor in skill
  name). Mobile: convert rows to stacked cards with labels (CSS only).
- Empty state if no results. Footnote: ranking rule summary + link `/method/`.

### `/s/<owner>/<slug>/` — Result page

1. Breadcrumb: `← Leaderboard / owner/slug`. Right: "Check your skill →".
2. Verdict panel: left: skill name H1, `owner/repo · link`, description,
   meta row (category, adapter + model, `N runs per side`, sandbox, date,
   `simulated` tag when true). Right: grade seal + score, verdict headline,
   proof strip.
3. If simulated: notice bar explaining the numbers come from the offline
   simulator.
4. Instrument grid, three panels:
   - **Impact**: big delta (`+27 pp`), CI text, verdict sentence, impact plot
     (without vs with skill, CI whiskers).
   - **Cost**: tokens %, steps %, seconds per task with baseline → skill
     values; note when the adapter reports no token data (cursor).
   - **Risk**: level pill, summary, counts; then the findings ledger table
     (severity, rule, file:line, message, evidence). Empty state: "No
     findings. The static scan read N files (X KB) and found nothing."
5. **Tasks**: per-task rows: title, category, goal, without/with success
   (e.g. `1/10 → 3/10`), delta, mini CI bar.
6. **Verdict notes**: Strengths and What to fix, side by side, from
   `score.strengths` / `score.fixes`.
7. **Put the badge in your README**: badge image, markdown snippet with copy
   button, badge URL, result JSON link (`/s/owner/slug/result.json`), shields
   endpoint (`/badge/owner/slug.json`), page URL.
8. **Raw runs**: table (task, side, run, pass, tokens in/out, steps, seconds,
   flags, log in `<details>`). Footer: "Recompute it yourself" links to
   `/docs/scoring/` and the JSON.
9. Bottom CTA: "Does your skill pass? Check it in 60 seconds." + command.

### `/method/` — How skills are ranked

Public ranking rule: eligibility (published JSON result in repo, ≥ 3 runs per
side), sort order (measured Impact `deltaPp` descending, tie-break score,
then id), how the score is computed (short table), caps, honesty rules (CIs
shown, "no clear effect" is a valid result, simulated rows labeled and ranked
alongside only in preview). Written plainly; links to `/docs/scoring/`.

### `/docs/` and `/docs/<slug>/`

Index lists pages grouped by `section` with descriptions. Article layout:
left sidebar (grouped links, current highlighted), content, right TOC (h2/h3
anchors), prev/next footer, `Edit this page` link to GitHub
(`https://github.com/Tanay-bot/skillproof/blob/main/docs/<file>`). Markdown
support: headings, paragraphs, bold/italic, inline code, fenced code blocks
(with tiny language label), bullet/ordered lists, tables, blockquotes,
`> [!NOTE]` / `> [!WARNING]` callouts, links, horizontal rules. External
links open normally; internal docs links (`./quickstart.md`, `scoring.md`)
are rewritten to `/docs/<slug>/`; relative links to `../schema/...` become
GitHub links. No client-side syntax highlighting library; a tiny optional
highlighter for `bash`/`ts`/`json` is welcome if clean (must escape HTML).

### `/404.html`, `robots.txt`, `sitemap.xml`

- 404: short, with links home/leaderboard/docs.
- `sitemap.xml`: all pages (home, leaderboard, method, docs, results) with
  `siteUrl()`.
- `robots.txt`: allow all + sitemap URL.

### Extra generated files

- `/badge/<owner>/<slug>.svg` — small README badge (`renderBadgeSvg`).
- `/badge/<owner>/<slug>.json` — shields.io endpoint:
  `{"schemaVersion":1,"label":"skillproof","message":"A- · 2026-12-21","color":"0b8f5a"}`.
- `/s/<owner>/<slug>/result.json` — the full ResultDocument.
- `/data/index.json` — array of light index rows: `{ id, name, owner, repo,
  description, category, score, grade, impactPp, ciLowPp, ciHighPp, risk,
  checkedAt, simulated }`. Category = category of the first task.

## 7. Motion

- Minimal and purposeful: hero proof-strip marker slides in on load (600ms
  ease-out); copy buttons show "Copied"; leaderboard row hover underline.
  Respect `prefers-reduced-motion: reduce` (disable all transitions/animations).
- No scroll-jacking, no parallax libraries, no animated backgrounds.

## 8. Accessibility

- Landmarks (`header`, `nav`, `main`, `footer`), one `h1` per page, skip link.
- Color never the only carrier: grade and risk always have text labels.
- Charts: `role="img"` + `aria-label` or `<title>` + visible text values.
- Tables: real `<thead>`/`<th scope>`; sort state via `aria-sort`.
- Focus-visible ring on all interactive elements; contrast ≥ 4.5:1 for text.
- `lang="en"`, meta description, canonical link, Open Graph/Twitter meta,
  favicon SVG.

## 9. Files

```
site/
  generate.ts        entry: builds site/dist (imports templates + data loaders)
  serve.ts           tiny static server for preview (127.0.0.1)
  lib/               markdown.ts, layout.ts, charts.ts, pages/*.ts, data.ts
  static/            site.css, site.js, logo.svg, favicon.svg, fonts/, demo.gif (may be added later)
```

Generated output must be self-contained: no external CSS/JS/font requests.

## 10. CLI output style (report module)

- Paper-friendly for light and dark terminals: no background fills, rely on
  bold/dim and a few colors (green for positive/good, amber for warnings, red
  for bad/high risk) only when color is enabled.
- Scorecard: rules made of `─`, section labels in a 9-char column, data in
  tabular layout, fits 72 columns. Follow the sample in the spec (§4.3) and
  add a short "What to fix" list when there is room.
