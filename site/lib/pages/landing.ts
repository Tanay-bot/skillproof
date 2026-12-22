/**
 * Landing page: / — see docs/DESIGN.md section 6.
 */
import type { ResultDocument } from '../../../src/core/types.js';
import { dateOnly, escapeHtml } from '../../../src/core/util.js';
import { renderBadgeSvg } from '../../../src/report/badge.js';
import { badgeMarkdown } from '../../../src/report/paths.js';
import { formatScorecard } from '../../../src/report/scorecard.js';
import { gradeChip, gradeSealSvg, proofStripSvg, riskPill, simTag, tag } from '../charts.js';
import type { SiteData } from '../data.js';
import { pp, rank2, signedPct } from '../format.js';
import { ctaBand, layout, regMarks, sectionHead, terminal, type Chrome } from '../layout.js';
import { resultPath } from './result.js';

const SPEC_EXAMPLE_SCORECARD = [
  '  SKILLPROOF   owner/skill',
  '  ──────────────────────────────────────────────────────────────────────',
  '  Impact    +18% task success   95% CI [+6, +29]   20 runs',
  '  Cost      +22% tokens · +9% steps · +1.4s/task',
  '  Risk      LOW   0 shell writes · 1 network call · 0 secrets read',
  '  ──────────────────────────────────────────────────────────────────────',
  '  Score     82 / 100   Grade A-',
  '  Verified  2026-12-21',
  '  Badge     https://skillproof.dev/badge/owner/skill.svg',
  '  Compare   https://skillproof.dev/s/owner/skill',
].join('\n');

function heroVisual(data: SiteData, chrome: Chrome, specimen: ResultDocument | null): string {
  if (chrome.hasDemoGif) {
    return [
      `<figure class="demo-frame">`,
      `  <div class="demo-bar"><span class="demo-title">zsh — skillproof</span><span class="demo-meta">30-second demo</span></div>`,
      `  <img class="demo-gif" src="/assets/demo.gif" alt="30-second demo: run npx skillproof check on a skill, read the scorecard, and add the badge to a README.">`,
      `</figure>`,
    ].join('\n');
  }
  const text = specimen ? formatScorecard(specimen, { color: false }) : SPEC_EXAMPLE_SCORECARD;
  const caption = specimen ? `Specimen scorecard · ${specimen.id}` : 'Example output · check a skill to replace it';
  return [
    `<figure class="demo-frame demo-fallback">`,
    `  <div class="demo-bar"><span class="demo-title">zsh — skillproof</span><span class="demo-meta">scorecard</span></div>`,
    `  <pre class="demo-pre" aria-label="Scorecard output">${escapeHtml(text.trimEnd())}</pre>`,
    `  <figcaption class="demo-caption">${escapeHtml(caption)}</figcaption>`,
    `</figure>`,
  ].join('\n');
}

function specimenStrip(specimen: ResultDocument): string {
  const s = specimen.score;
  const href = `/s/${resultPath(specimen)}/`;
  return [
    `<section class="specimen-wrap" aria-label="Specimen scorecard">`,
    `  <div class="container">`,
    `    <div class="specimen panel">`,
    `      ${regMarks()}`,
    `      <div class="specimen-seal">${gradeSealSvg(s.grade, s.total, 104)}</div>`,
    `      <div class="specimen-main">`,
    `        <p class="eyebrow eyebrow-tight">Specimen scorecard${specimen.engine.simulated ? ` ${simTag()}` : ''}</p>`,
    `        <h2 class="specimen-name"><a href="${href}">${escapeHtml(specimen.skill.name)}</a> <span class="specimen-owner">${escapeHtml(specimen.id)}</span></h2>`,
    `        <p class="specimen-headline">${escapeHtml(s.headline)} <span class="muted">· 95% CI [${pp(specimen.impact.ciLowPp)}, ${pp(specimen.impact.ciHighPp)}]</span></p>`,
    `        ${proofStripSvg(s.total, s.grade)}`,
    `      </div>`,
    `      <div class="specimen-side">`,
    `        <dl class="specimen-facts">`,
    `          <div><dt>Cost</dt><dd>${signedPct(specimen.cost.tokensDeltaPct)} tokens · ${signedPct(specimen.cost.stepsDeltaPct)} steps</dd></div>`,
    `          <div><dt>Risk</dt><dd>${riskPill(specimen.risk.level)} <span class="muted">${escapeHtml(specimen.risk.summary)}</span></dd></div>`,
    `          <div><dt>Checked</dt><dd>${dateOnly(specimen.checkedAt)} · ${specimen.runs.length} runs</dd></div>`,
    `        </dl>`,
    `        <a class="text-link" href="${href}">Open the full scorecard <span aria-hidden="true">→</span></a>`,
    `      </div>`,
    `    </div>`,
    `  </div>`,
    `</section>`,
  ].join('\n');
}

function problemSection(): string {
  const stats: Array<{ num: string; label: string }> = [
    { num: '1.45M', label: 'skills listed across marketplaces' },
    { num: '11,870', label: 'have any grade at all' },
    { num: '63<small>/100</small>', label: 'median score' },
    { num: '1%', label: 'earn an A' },
    { num: '62%', label: 'can run shell commands or reach the network' },
  ];
  return [
    `<section class="band" id="problem" aria-labelledby="problem-title">`,
    `  <div class="container">`,
    `    ${sectionHead('01 — The problem', 'A skill is a box with a <em>nice README.</em>')}`,
    `    <p class="lede">Agents learn new abilities by loading <strong>skills</strong>: small folders with a markdown file and some scripts. The format is simple, so people publish them by the hundreds of thousands. Nobody knows which ones work.</p>`,
    `    <div class="stat-grid">`,
    ...stats.map(
      (s, i) =>
        `      <div class="stat"><p class="stat-index">${String(i + 1).padStart(2, '0')}</p><p class="stat-num">${s.num}</p><p class="stat-label">${s.label}</p></div>`,
    ),
    `    </div>`,
    `    <p class="lede lede-narrow">Quality signals are broken. A skill with many stars is not more likely to work, because stars measure marketing, not results. Users install and hope. Authors have no way to prove their work. Platforms have no fair way to rank it.</p>`,
    `  </div>`,
    `</section>`,
  ].join('\n');
}

function methodSection(chrome: Chrome): string {
  const steps: Array<{ title: string; body: string }> = [
    {
      title: 'Take a real task',
      body: 'For example: “fix the failing test in this repo”. Every task has a check that can decide pass or fail without a human.',
    },
    {
      title: 'Run without the skill',
      body: 'Record success, tokens, steps and time. This is the baseline: what the agent does on its own.',
    },
    {
      title: 'Run with the skill',
      body: 'Same model, same task, same sandbox limits, same check. Only the skill differs.',
    },
    {
      title: 'Repeat N times',
      body: 'Agents are noisy, so one run is an anecdote. We report the difference with honest error bars.',
    },
  ];
  return [
    `<section class="band band-alt" id="method" aria-labelledby="method-title">`,
    `  <div class="container">`,
    `    ${sectionHead('02 — The method', 'A skill is a claim. <em>We run the test.</em>', 'Every skill README says some version of “this makes your agent better at X”. Skillproof turns that sentence into a measurement: an A/B test on the agent itself.')}`,
    `    <ol class="steps">`,
    ...steps.map(
      (s, i) =>
        `      <li class="step"><span class="step-num">${String(i + 1).padStart(2, '0')}</span><h3>${s.title}</h3><p>${s.body}</p></li>`,
    ),
    `    </ol>`,
    `    <div class="two-col">`,
    `      <div class="note-card">`,
    `        <p class="eyebrow eyebrow-tight">Placebo skills</p>`,
    `        <h3>A long, well-written file that changes nothing.</h3>`,
    `        <p>Rubrics score the wording, so a placebo can look excellent. A baseline run sees a delta of zero.</p>`,
    `      </div>`,
    `      <div class="note-card">`,
    `        <p class="eyebrow eyebrow-tight">Active harm</p>`,
    `        <h3>A clean-looking skill that makes the agent worse.</h3>`,
    `        <p>Slower, costlier or wrong. Rubrics cannot see it. An A/B test can, and a skill that harms the agent cannot pass.</p>`,
    `      </div>`,
    `    </div>`,
    `    <p class="section-link"><a class="text-link" href="${chrome.docs.some((d) => d.slug === 'how-it-works') ? '/docs/how-it-works/' : '/docs/'}">Read the A/B method in plain words <span aria-hidden="true">→</span></a></p>`,
    `  </div>`,
    `</section>`,
  ].join('\n');
}

function scorecardSection(): string {
  const parts: Array<{ label: string; question: string; line: string }> = [
    {
      label: 'Impact',
      question: 'Does the agent do better with it?',
      line: '+18% task success, 95% CI [+6, +29], 20 runs',
    },
    {
      label: 'Cost',
      question: 'What does it take to get that gain?',
      line: '+22% tokens, +9% steps, +1.4s per task',
    },
    {
      label: 'Risk',
      question: 'What can it do to my machine and data?',
      line: 'Static scan: 1 network call, 0 shell writes, 0 secrets read. Risk: LOW',
    },
  ];
  const rules = [
    'A skill with no measured impact cannot score high, however clean it is.',
    'A skill with a HIGH risk flag is capped, however effective it is.',
    'A skill that harms the agent cannot pass.',
    'The raw numbers are always shown. The score never hides the data.',
  ];
  return [
    `<section class="band" id="scorecard" aria-labelledby="scorecard-title">`,
    `  <div class="container">`,
    `    ${sectionHead('03 — The scorecard', 'Three readings. <em>One honest score.</em>', 'Every check returns the same shape: Impact, Cost and Risk. Then one headline number from 0 to 100 and one letter grade, because badges need to be readable at a glance.')}`,
    `    <div class="parts">`,
    ...parts.map(
      (p, i) =>
        `      <article class="part"><p class="part-index">${String(i + 1).padStart(2, '0')}</p><h3 class="part-label">${p.label}</h3><p class="part-q">${p.question}</p><p class="part-line"><code>${escapeHtml(p.line)}</code></p></article>`,
    ),
    `    </div>`,
    `    <div class="score-rules panel">`,
    `      ${regMarks()}`,
    `      <div class="score-rules-main">`,
    `        <p class="eyebrow eyebrow-tight">Rules for the Skillproof Score</p>`,
    `        <ul class="rule-list">`,
    ...rules.map((r) => `          <li>${escapeHtml(r)}</li>`),
    `        </ul>`,
    `      </div>`,
    `      <div class="score-rules-formula">`,
    `        <p class="formula-row"><span>Impact</span><b>60</b></p>`,
    `        <p class="formula-row"><span>Cost</span><b>25</b></p>`,
    `        <p class="formula-row"><span>Risk</span><b>15</b></p>`,
    `        <p class="formula-total"><span>Score</span><b>0–100</b></p>`,
    `        <p class="formula-grade">Grade A+ to F</p>`,
    `      </div>`,
    `    </div>`,
    `    <p class="section-link"><a class="text-link" href="/method/">How skills are ranked <span aria-hidden="true">→</span></a><a class="text-link" href="/docs/scoring/">The full scoring model <span aria-hidden="true">→</span></a></p>`,
    `  </div>`,
    `</section>`,
  ].join('\n');
}

function badgeSection(data: SiteData, chrome: Chrome): string {
  const sample: ResultDocument | null = data.results[0] ?? null;
  const badgeInput = sample
    ? { grade: sample.score.grade, score: sample.score.total, date: sample.checkedAt, simulated: sample.engine.simulated }
    : { grade: 'A-' as const, score: 87, date: '2026-12-21', simulated: false };
  // Two inline copies share the same SVG source; suffix the clipPath id so every id stays unique.
  const inlineBadge = (suffix: string) => renderBadgeSvg(badgeInput).replace(/sp-badge-clip/g, `sp-badge-clip-${suffix}`);
  const snippet = sample
    ? badgeMarkdown(sample)
    : '[![Skillproof badge: A-](https://skillproof.dev/badge/owner/skill.svg)](https://skillproof.dev/s/owner/skill)';
  const live = sample ? `Live example: <a href="/s/${resultPath(sample)}/">${escapeHtml(sample.id)}</a>` : 'Example badge';
  return [
    `<section class="band band-alt" id="badge" aria-labelledby="badge-title">`,
    `  <div class="container">`,
    `    ${sectionHead('04 — The badge', 'Proof you can <em>wear.</em>', 'A small, clean SVG with the grade and the date. It links to the full scorecard with the raw runs, so a reader can re-check the claim instead of trusting it.')}`,
    `    <div class="badge-grid">`,
    `      <div class="badge-card badge-card-light">`,
    `        <p class="badge-card-label">On light paper</p>`,
    `        <div class="badge-stage">${inlineBadge('light')}</div>`,
    `      </div>`,
    `      <div class="badge-card badge-card-dark">`,
    `        <p class="badge-card-label">On a dark GitHub README</p>`,
    `        <div class="badge-stage">${inlineBadge('dark')}</div>`,
    `      </div>`,
    `      <div class="badge-copy">`,
    `        <p class="eyebrow eyebrow-tight">${live}</p>`,
    `        <h3>One line of markdown. A reproducible command behind it.</h3>`,
    `        <div class="codeblock codeblock-inline">`,
    `          <div class="codeblock-bar"><span class="codeblock-lang">markdown</span><button class="copy-btn codeblock-copy" type="button" data-copy="${escapeHtml(snippet)}" aria-label="Copy badge markdown">Copy</button></div>`,
    `          <pre><code>${escapeHtml(snippet)}</code></pre>`,
    `        </div>`,
    `        <ul class="tick-list">`,
    `          <li>Grade and date, readable at 1× on light and dark themes.</li>`,
    `          <li>Clicking opens the scorecard, the task breakdown and the raw runs.</li>`,
    `          <li>Simulated previews carry a <code>demo</code> marker. Never a fake “verified”.</li>`,
    `          <li>Also available as a shields.io endpoint and plain JSON.</li>`,
    `        </ul>`,
    `      </div>`,
    `    </div>`,
    `  </div>`,
    `</section>`,
  ].join('\n');
}

function ladderSection(data: SiteData): string {
  const top = data.tableRows.slice(0, 5);
  let inner: string;
  if (top.length === 0) {
    inner = [
      `<div class="empty-panel panel">`,
      `  ${regMarks()}`,
      `  <p class="eyebrow eyebrow-tight">The index is empty</p>`,
      `  <h3>No skills checked yet.</h3>`,
      `  <p>Seed the leaderboard with <code>npm run seed</code>, or check a skill and publish its JSON result.</p>`,
      `</div>`,
    ].join('\n');
  } else {
    inner = [
      `<div class="table-wrap ladder-wrap">`,
      `  <table class="ladder-table">`,
      `    <thead><tr><th scope="col">#</th><th scope="col">Skill</th><th scope="col">Category</th><th scope="col">Impact</th><th scope="col">Score</th><th scope="col">Risk</th></tr></thead>`,
      `    <tbody>`,
      ...top.map((r, i) => {
        const delta =
          r.impactPp > 0
            ? `<span class="delta delta-up">${pp(r.impactPp)}</span>`
            : r.impactPp < 0
              ? `<span class="delta delta-down">${pp(r.impactPp)}</span>`
              : `<span class="delta">0 pp</span>`;
        return `      <tr><td class="mono">${rank2(i + 1)}</td><td><a class="ladder-name" href="/s/${r.path}/">${escapeHtml(r.name)}</a> <span class="ladder-owner">${escapeHtml(r.owner ?? 'local')}${r.repo ? `/${escapeHtml(r.repo)}` : ''}</span>${r.simulated ? ' <span class="mini-demo">demo</span>' : ''}</td><td>${tag(r.category)}</td><td class="mono">${delta}</td><td class="mono"><span class="ladder-score">${r.score}</span> ${gradeChip(r.grade)}</td><td>${riskPill(r.risk)}</td></tr>`;
      }),
      `    </tbody>`,
      `  </table>`,
      `</div>`,
    ].join('\n');
  }
  const previewNote =
    data.simulatedCount > 0
      ? `      <p class="fine-note">Preview data: ${data.simulatedCount} of ${data.results.length} rows come from the offline simulator. Real checks replace them.</p>`
      : '';
  return [
    `<section class="band" id="ladder" aria-labelledby="ladder-title">`,
    `  <div class="container">`,
    `    ${sectionHead('05 — The ladder', 'Ranked by <em>measured impact.</em>', 'A static page, sorted by measured Impact, with the score and risk visible. Filters: category, agent and risk level. No install counts, no star counts in the ranking.')}`,
    inner,
    previewNote,
    `    <p class="section-link"><a class="btn btn-ghost" href="/leaderboard/">Open the full leaderboard <span aria-hidden="true">→</span></a></p>`,
    `  </div>`,
    `</section>`,
  ].join('\n');
}

export function renderLanding(data: SiteData, chrome: Chrome): string {
  const specimen = data.results[0] ?? null;
  const body = [
    `<section class="hero">`,
    `  <div class="hero-grid-bg" aria-hidden="true"></div>`,
    `  <div class="container hero-grid">`,
    `    <div class="hero-copy">`,
    `      <p class="eyebrow">Open source · Agent skills · v0.1</p>`,
    `      <h1>A test suite and <em>trust badge</em> for AI agent skills.</h1>`,
    `      <p class="hero-sub">Skillproof A/B tests any skill on real tasks, then hands you a scorecard and a badge you can wear.</p>`,
    `      ${terminal('npx skillproof check owner/skill')}`,
    `      <div class="hero-actions">`,
    `        <a class="btn btn-primary" href="${chrome.docs.some((d) => d.slug === 'quickstart') ? '/docs/quickstart/' : '/docs/'}">Check your skill <span aria-hidden="true">→</span></a>`,
    `        <a class="btn btn-ghost" href="/leaderboard/">See the leaderboard</a>`,
    `      </div>`,
    `      <p class="hero-note">No sign-up. Free to check, free to see. Static scan runs offline with no API key.</p>`,
    `    </div>`,
    `    <div class="hero-visual">`,
    heroVisual(data, chrome, specimen),
    `    </div>`,
    `  </div>`,
    `  <div class="container"><div class="ruler ruler-hero" aria-hidden="true"></div></div>`,
    `</section>`,
    specimen ? specimenStrip(specimen) : '',
    problemSection(),
    methodSection(chrome),
    scorecardSection(),
    badgeSection(data, chrome),
    ladderSection(data),
    ctaBand(chrome),
  ]
    .filter(Boolean)
    .join('\n');

  return layout(
    {
      title: 'Skillproof — A test suite and trust badge for AI agent skills',
      description:
        'Skillproof A/B tests any AI agent skill on real tasks and returns a scorecard with honest error bars, a 0–100 score and a README badge you can wear.',
      path: '/',
      ogType: 'website',
    },
    body,
    chrome,
  );
}
