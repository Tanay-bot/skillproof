/**
 * Leaderboard: /leaderboard/ — see docs/DESIGN.md section 6.
 *
 * Server-renders the full table (works without JS) and embeds the same rows
 * as JSON so site.js can filter, sort and sync the URL query.
 */
import { dateOnly, escapeHtml, truncate } from '../../../src/core/util.js';
import { ciBarSvg, gradeChip, riskPill, tag } from '../charts.js';
import type { LeaderboardRow, SiteData } from '../data.js';
import { fmtInt, pct, pp, rank2 } from '../format.js';
import { layout, type Chrome } from '../layout.js';

function deltaClass(value: number): string {
  return value > 0 ? 'delta delta-up' : value < 0 ? 'delta delta-down' : 'delta';
}

function rowHtml(row: LeaderboardRow, rank: number): string {
  const ownerLine = `${row.owner ?? 'local'}${row.repo ? `/${row.repo}` : ''}`;
  return [
    `<tr class="lb-row" data-id="${escapeHtml(row.id)}" data-href="/s/${row.path}/">`,
    `  <td class="lb-rank mono" data-label="Rank">${rank2(rank)}</td>`,
    `  <td class="lb-skill" data-label="Skill">`,
    `    <a class="lb-name" href="/s/${row.path}/">${escapeHtml(row.name)}</a>${row.simulated ? ' <span class="mini-demo" title="Simulated preview">demo</span>' : ''}`,
    `    <span class="lb-owner">${escapeHtml(ownerLine)}</span>`,
    `    <span class="lb-desc">${escapeHtml(truncate(row.description, 110))}</span>`,
    `  </td>`,
    `  <td class="lb-cat" data-label="Category">${tag(row.category)}</td>`,
    `  <td class="lb-impact" data-label="Impact">`,
    `    <div class="lb-impact-inner">`,
    `      ${ciBarSvg(row.impactPp, row.ciLowPp, row.ciHighPp, { width: 156 })}`,
    `      <span class="lb-impact-text"><b class="${deltaClass(row.impactPp)}">${pp(row.impactPp)}</b><span class="lb-ci">95% CI ${pp(row.ciLowPp)} to ${pp(row.ciHighPp)}</span></span>`,
    `    </div>`,
    `  </td>`,
    `  <td class="lb-score" data-label="Score"><span class="score-num">${row.score}</span> ${gradeChip(row.grade)}</td>`,
    `  <td class="lb-risk" data-label="Risk">${riskPill(row.risk)}</td>`,
    `  <td class="lb-date" data-label="Checked"><time datetime="${escapeHtml(row.checkedAt)}">${dateOnly(row.checkedAt)}</time></td>`,
    `</tr>`,
  ].join('\n');
}

function statCells(data: SiteData): string {
  const s = data.stats;
  const cells: Array<{ k: string; v: string; n?: string }> = [
    { k: 'Skills checked', v: fmtInt(s.count) },
    { k: 'Categories', v: fmtInt(s.categoryCount) },
    { k: 'Median score', v: s.count > 0 ? String(s.medianScore) : '—', n: 'out of 100' },
    { k: 'Clear positive impact', v: s.count > 0 ? pct(s.helpsShare, 0) : '—', n: s.count > 0 ? `${s.helpsCount} of ${s.count} skills help` : undefined },
    { k: 'Total runs', v: fmtInt(s.totalRuns) },
    { k: 'Last updated', v: s.lastUpdated ?? '—' },
  ];
  return cells
    .map(
      (c) =>
        `      <div class="stat-cell"><p class="stat-cell-k">${escapeHtml(c.k)}</p><p class="stat-cell-v">${escapeHtml(c.v)}</p>${c.n ? `<p class="stat-cell-n">${escapeHtml(c.n)}</p>` : ''}</div>`,
    )
    .join('\n');
}

export function renderLeaderboard(data: SiteData, chrome: Chrome): string {
  const rows = data.tableRows;
  const simulated = data.simulatedCount;
  const total = data.results.length;
  const categories = data.categories;

  const notice =
    simulated > 0
      ? `    <div class="notice notice-preview" role="note"><span class="notice-mark" aria-hidden="true">!</span><p><strong>Preview data:</strong> ${simulated === total ? `all ${total}` : `${simulated} of ${total}`} ${total === 1 ? 'row was' : 'rows were'} produced with the offline simulator (no model calls). Real checks replace them. <a href="/docs/quickstart/">Run a real check →</a></p></div>`
      : '';

  const chips = [
    `        <button type="button" class="chip is-active" data-category="all" aria-pressed="true">All<span class="chip-count">${total}</span></button>`,
    ...categories.map((c) => {
      const count = rows.filter((r) => r.category === c).length;
      return `        <button type="button" class="chip" data-category="${c}" aria-pressed="false">${c}<span class="chip-count">${count}</span></button>`;
    }),
  ].join('\n');

  const agentOptions = data.agents
    .map(
      (a) =>
        `            <option value="${escapeHtml(a.id)}">${escapeHtml(a.label)}${a.simulated ? ' (simulated)' : ''} · ${a.count}</option>`,
    )
    .join('\n');

  const tableRows =
    rows.length > 0
      ? rows.map((r, i) => rowHtml(r, i + 1)).join('\n')
      : `<tr class="lb-empty-row"><td colspan="7"><div class="lb-empty"><p class="eyebrow eyebrow-tight">No results yet</p><h2>The index is empty.</h2><p>Seed the leaderboard with <code>npm run seed</code>, or run <code>npx @tanay-bot/skillproof check owner/skill --json --out data/results/owner__skill.json</code> and rebuild the site.</p><a class="btn btn-primary" href="/docs/quickstart/">Check your first skill <span aria-hidden="true">→</span></a></div></td></tr>`;

  const dataJson = JSON.stringify(rows).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

  const body = [
    `<header class="page-head page-head-index">`,
    `  <div class="container">`,
    `    <p class="eyebrow">The index</p>`,
    `    <h1 class="page-title">The leaderboard</h1>`,
    `    <p class="page-deck">Ranked by measured impact, not by stars. Every row links to the raw runs.</p>`,
    `  </div>`,
    `  <div class="ruler" aria-hidden="true"></div>`,
    `</header>`,
    `<section class="band band-tight" aria-label="Leaderboard">`,
    `  <div class="container">`,
    notice,
    `    <div class="stat-strip">`,
    statCells(data),
    `    </div>`,
    `    <form class="lb-controls" id="lb-controls" role="search" aria-label="Filter the leaderboard">`,
    `      <div class="lb-search">`,
    `        <label class="sr-only" for="lb-q">Search by skill or owner</label>`,
    `        <input id="lb-q" name="q" type="search" placeholder="Search skill or owner…" autocomplete="off" spellcheck="false">`,
    `      </div>`,
    `      <div class="lb-chips" role="group" aria-label="Filter by category">`,
    chips,
    `      </div>`,
    `      <div class="lb-selects">`,
    `        <label class="lb-field"><span>Agent</span><select id="lb-agent"><option value="all">All agents</option>`,
    agentOptions,
    `        </select></label>`,
    `        <label class="lb-field"><span>Risk</span><select id="lb-risk"><option value="all">All levels</option><option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option></select></label>`,
    `        <label class="lb-field"><span>Sort</span><select id="lb-sort"><option value="impact">Impact: high to low</option><option value="score">Score: high to low</option><option value="cost">Cost: lowest first</option><option value="newest">Newest first</option></select></label>`,
    `      </div>`,
    `    </form>`,
    `    <div class="lb-meta">`,
    `      <p class="lb-count" id="lb-count" role="status" aria-live="polite">Showing all ${fmtInt(rows.length)} ${rows.length === 1 ? 'skill' : 'skills'}</p>`,
    `      <button type="button" class="text-btn" id="lb-reset" hidden>Reset filters</button>`,
    `    </div>`,
    `    <div class="table-wrap lb-table-wrap">`,
    `      <table class="lb-table" id="lb-table">`,
    `        <thead>`,
    `          <tr>`,
    `            <th scope="col" class="col-rank">#</th>`,
    `            <th scope="col">Skill</th>`,
    `            <th scope="col">Category</th>`,
    `            <th scope="col" data-col="impact" aria-sort="descending"><button type="button" class="th-sort" data-sort="impact">Impact <span class="th-arrow" aria-hidden="true">↓</span></button></th>`,
    `            <th scope="col" data-col="score" aria-sort="none"><button type="button" class="th-sort" data-sort="score">Score <span class="th-arrow" aria-hidden="true"></span></button></th>`,
    `            <th scope="col">Risk</th>`,
    `            <th scope="col" data-col="newest" aria-sort="none"><button type="button" class="th-sort" data-sort="newest">Checked <span class="th-arrow" aria-hidden="true"></span></button></th>`,
    `          </tr>`,
    `        </thead>`,
    `        <tbody id="lb-body">`,
    tableRows,
    `        </tbody>`,
    `      </table>`,
    `    </div>`,
    `    <noscript><p class="fine-note">Filters need JavaScript. The full table is shown in ranking order above. Last updated: ${escapeHtml(data.stats.lastUpdated ?? '—')}.</p></noscript>`,
    `    <p class="fine-note lb-foot">Ranking rule: measured Impact (skill success minus baseline success, in percentage points), highest first. Tie-break: Skillproof Score, then id. Rows marked <span class="mono">demo</span> are simulated previews. <a href="/method/">Read the full ranking rule →</a></p>`,
    `    <script type="application/json" id="lb-data">${dataJson}</script>`,
    `  </div>`,
    `</section>`,
  ].join('\n');

  return layout(
    {
      title: 'Leaderboard — Agent skills ranked by measured impact',
      description:
        'The Skillproof leaderboard: agent skills ranked by measured Impact from A/B tests, with the Skillproof Score, risk level and links to the raw runs.',
      path: '/leaderboard/',
      bodyClass: 'page-leaderboard',
    },
    body,
    chrome,
  );
}
