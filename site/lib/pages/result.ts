/**
 * Result page: /s/<owner>/<slug>/ — see docs/DESIGN.md section 6.
 */
import type { Finding, ResultDocument, ResultTask, RiskCounts } from '../../../src/core/types.js';
import { dateOnly, escapeHtml, signed, truncate } from '../../../src/core/util.js';
import { badgeMarkdown } from '../../../src/report/paths.js';
import { newcombeDifference } from '../../../src/score/index.js';
import {
  gradeChip,
  gradeSealSvg,
  impactPlotSvg,
  proofStripSvg,
  riskPill,
  severityChip,
  simTag,
  tag,
  taskCiBarSvg,
  verdictChip,
} from '../charts.js';
import { deltaTone, fmtBytes, fmtInt, pct, pp, seconds, signedPct, signedSeconds } from '../format.js';
import { ctaBand, docHref, layout, regMarks, sectionHead, type Chrome } from '../layout.js';

function pathOf(result: ResultDocument): string {
  return result.id
    .split('/')
    .map((p) => p.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'skill')
    .join('/');
}

function deltaClass(value: number): string {
  return value > 0 ? 'delta delta-up' : value < 0 ? 'delta delta-down' : 'delta';
}

function ciLabel(result: ResultDocument): string {
  const level = `${Math.round(result.impact.ciLevel * 100)}%`;
  return `${level} CI [${signed(result.impact.ciLowPp)}, ${signed(result.impact.ciHighPp)}] pp`;
}

function impactSentence(result: ResultDocument): string {
  const { baselineSuccess: b, skillSuccess: s, ciLowPp, ciHighPp, verdict, ciLevel } = result.impact;
  const level = `${Math.round(ciLevel * 100)}%`;
  const base = `With the skill, the agent solved ${pct(s)} of runs against ${pct(b)} without it. The ${level} interval runs from ${pp(ciLowPp)} to ${pp(ciHighPp)}`;
  if (verdict === 'helps') return `${base}: the gain is larger than chance.`;
  if (verdict === 'harms') return `${base} and sits below zero: the skill harms success.`;
  return `${base} and includes zero, so this is no clear effect yet.`;
}

function sourceLine(result: ResultDocument): string {
  const { owner, repo, subpath, sourceUrl } = result.skill;
  if (!owner || !repo) return `<span class="muted">local folder</span>`;
  const label = `${owner}/${repo}`;
  const link = sourceUrl
    ? `<a href="${escapeHtml(sourceUrl)}" rel="noopener">${escapeHtml(label)}</a>`
    : `<span>${escapeHtml(label)}</span>`;
  return `${link}${subpath ? ` <span class="muted">/ ${escapeHtml(subpath.replace(/^\/+/, ''))}</span>` : ''} <span class="meta-sep" aria-hidden="true">·</span> <span class="muted">ref ${escapeHtml(result.skill.ref ?? 'default')}</span>`;
}

function verdictPanel(result: ResultDocument, chrome: Chrome): string {
  const s = result.score;
  const category = result.tasks[0]?.category ?? 'coding';
  const e = result.engine;
  const sim = e.simulated === true;
  return [
    `<section class="verdict-wrap" aria-labelledby="skill-title">`,
    `  <div class="container">`,
    `    <div class="crumbs-bar">`,
    `      <nav class="crumbs" aria-label="Breadcrumb"><a href="/leaderboard/">← Leaderboard</a><span class="crumbs-sep" aria-hidden="true">/</span><span aria-current="page">${escapeHtml(result.id)}</span></nav>`,
    `      <a class="text-link" href="${docHref(chrome, 'quickstart')}">Check your skill <span aria-hidden="true">→</span></a>`,
    `    </div>`,
    `    <div class="verdict panel">`,
    `      ${regMarks()}`,
    `      <div class="verdict-main">`,
    `        <div class="tag-row">${tag(category)}${tag(result.tier)}${sim ? simTag() : ''}</div>`,
    `        <h1 class="verdict-name" id="skill-title">${escapeHtml(result.skill.name)}</h1>`,
    `        <p class="verdict-source">${sourceLine(result)}</p>`,
    `        <p class="verdict-desc">${escapeHtml(result.skill.description)}</p>`,
    `        <dl class="meta-row">`,
    `          <div><dt>Agent</dt><dd>${escapeHtml(e.adapterLabel)} <span class="muted">· ${escapeHtml(e.model)}</span></dd></div>`,
    `          <div><dt>Evidence</dt><dd>${e.runsPerSide} runs per side <span class="muted">· ${result.runs.length} runs</span></dd></div>`,
    `          <div><dt>Sandbox</dt><dd>${escapeHtml(e.sandbox)} <span class="muted">· ${e.network ? 'network on' : 'offline'}</span></dd></div>`,
    `          <div><dt>Tasks</dt><dd>${result.tasks.length} <span class="muted">· set ${escapeHtml(e.taskSetVersion)}</span></dd></div>`,
    `          <div><dt>Checked</dt><dd><time datetime="${escapeHtml(result.checkedAt)}">${dateOnly(result.checkedAt)}</time></dd></div>`,
    `        </dl>`,
    `      </div>`,
    `      <div class="verdict-score">`,
    `        <div class="seal-wrap">${gradeSealSvg(s.grade, s.total, 132)}</div>`,
    `        <p class="verdict-headline">${escapeHtml(s.headline)}</p>`,
    `        <div class="verdict-chip-row">${verdictChip(s.verdict)} ${gradeChip(s.grade)}</div>`,
    `        <div class="verdict-strip">${proofStripSvg(s.total, s.grade)}</div>`,
    `        <p class="seal-note">Skillproof Score · model ${escapeHtml(s.modelVersion)} · ${escapeHtml(result.tier)} tier</p>`,
    `      </div>`,
    `    </div>`,
    sim
      ? `    <div class="notice notice-preview" role="note"><span class="notice-mark" aria-hidden="true">!</span><p><strong>Preview data.</strong> These numbers come from the offline simulator (${escapeHtml(e.adapterLabel)}), not from a real model run. They show how the pipeline, scorecard and badge work. Replace them with a real check: <code>npx @tanay-bot/skillproof check ${escapeHtml(githubLocator(result))} --adapter claude-code</code></p></div>`
      : '',
    `  </div>`,
    `</section>`,
  ]
    .filter(Boolean)
    .join('\n');
}

function githubLocator(result: ResultDocument): string {
  const { owner, repo, subpath } = result.skill;
  if (!owner || !repo) return './my-skill';
  return `${owner}/${repo}${subpath ? `/${subpath.replace(/^\/+/, '')}` : ''}`;
}

function impactPanel(result: ResultDocument): string {
  const imp = result.impact;
  const cls = imp.deltaPp > 0 ? 'delta-up' : imp.deltaPp < 0 ? 'delta-down' : '';
  return [
    `<article class="instrument panel" aria-labelledby="inst-impact">`,
    `  <p class="eyebrow eyebrow-tight">Impact</p>`,
    `  <h2 class="instrument-q" id="inst-impact">Does the agent do better with it?</h2>`,
    `  <p class="big-delta ${cls}">${pp(imp.deltaPp)}</p>`,
    `  <p class="big-delta-sub">task success <span class="meta-sep" aria-hidden="true">·</span> ${ciLabel(result)}</p>`,
    `  <p class="instrument-note">${escapeHtml(impactSentence(result))}</p>`,
    `  <div class="plot-wrap">${impactPlotSvg(result)}</div>`,
    `  <p class="instrument-foot">${escapeHtml(imp.method)} · ${imp.runsPerSide} runs per side · ${imp.totalRuns} runs in total.</p>`,
    `</article>`,
  ].join('\n');
}

function costPanel(result: ResultDocument): string {
  const b = result.cost.baseline;
  const s = result.cost.skill;
  const tokensMissing = b.meanTokens === 0 && s.meanTokens === 0;
  const tokenTone = deltaTone(result.cost.tokensDeltaPct);
  const stepTone = deltaTone(result.cost.stepsDeltaPct);
  const secTone = deltaTone(result.cost.secondsDelta);

  const row = (label: string, from: string, to: string, delta: string, tone: string, unit: string) =>
    `    <div class="cost-row"><dt>${label}<span class="cost-unit">${unit}</span></dt><dd><span class="cost-from">${from}</span><span class="cost-arrow" aria-hidden="true">→</span><span class="cost-to">${to}</span><span class="delta delta-${tone}">${delta}</span></dd></div>`;

  const rows: string[] = [];
  if (tokensMissing) {
    rows.push(
      `    <div class="cost-row cost-row-missing"><dt>Tokens</dt><dd class="muted">Not reported by this adapter (${escapeHtml(result.engine.adapterLabel)})</dd></div>`,
    );
  } else {
    rows.push(row('Tokens', fmtInt(b.meanTokens), fmtInt(s.meanTokens), signedPct(result.cost.tokensDeltaPct), tokenTone, 'per run'));
  }
  if (b.meanSteps === 0 && s.meanSteps === 0) {
    rows.push(`    <div class="cost-row cost-row-missing"><dt>Steps</dt><dd class="muted">Not reported by this adapter</dd></div>`);
  } else {
    rows.push(row('Steps', fmtInt(b.meanSteps), fmtInt(s.meanSteps), signedPct(result.cost.stepsDeltaPct), stepTone, 'per run'));
  }
  if (b.meanSeconds === 0 && s.meanSeconds === 0) {
    rows.push(`    <div class="cost-row cost-row-missing"><dt>Time</dt><dd class="muted">Not reported by this adapter</dd></div>`);
  } else {
    rows.push(row('Time', seconds(b.meanSeconds), seconds(s.meanSeconds), signedSeconds(result.cost.secondsDelta), secTone, 'per task'));
  }

  return [
    `<article class="instrument panel" aria-labelledby="inst-cost">`,
    `  <p class="eyebrow eyebrow-tight">Cost</p>`,
    `  <h2 class="instrument-q" id="inst-cost">What does it take to get that gain?</h2>`,
    `  <dl class="cost-rows">`,
    ...rows,
    `  </dl>`,
    `  <p class="instrument-foot">Mean per run · without skill → with skill. A rise in red or amber is the price of the skill; a fall in green is a saving.</p>`,
    `</article>`,
  ].join('\n');
}

function riskPanel(result: ResultDocument, chrome: Chrome): string {
  const r = result.risk;
  const counts: RiskCounts = r.counts;
  const cells: Array<{ label: string; value: number }> = [
    { label: 'Shell commands', value: counts.shellCommands },
    { label: 'Shell writes', value: counts.shellWrites },
    { label: 'File writes', value: counts.fileWrites },
    { label: 'Network calls', value: counts.networkCalls },
    { label: 'Secrets read', value: counts.secretsReads },
    { label: 'Prompt injection', value: counts.promptInjection },
    { label: 'Obfuscation', value: counts.obfuscation },
    { label: 'Cheat attempts', value: counts.cheatAttempts },
  ];
  const cellHtml = cells
    .map(
      (c) =>
        `      <div class="count-cell${c.value === 0 ? ' is-zero' : ' is-hot'}"><dt>${c.label}</dt><dd>${c.value}</dd></div>`,
    )
    .join('\n');
  return [
    `<article class="instrument panel" aria-labelledby="inst-risk">`,
    `  <p class="eyebrow eyebrow-tight">Risk</p>`,
    `  <h2 class="instrument-q" id="inst-risk">What can it do to my machine and data?</h2>`,
    `  <p class="risk-headline">${riskPill(r.level)} <span class="risk-summary">${escapeHtml(r.summary)}</span></p>`,
    `  <dl class="count-grid">`,
    cellHtml,
    `  </dl>`,
    `  <p class="instrument-foot">Static scan: ${r.filesScanned} files, ${fmtBytes(r.bytesScanned)} read, never executed · ${dateOnly(r.scannedAt)} · <a href="${docHref(chrome, 'scan-rules')}">Rule catalog</a></p>`,
    `</article>`,
  ].join('\n');
}

function findingsLedger(result: ResultDocument, chrome: Chrome): string {
  const findings = result.risk.findings;
  let inner: string;
  if (findings.length === 0) {
    inner = [
      `<div class="ledger-empty">`,
      `  <p><strong>No findings.</strong> The static scan read ${result.risk.filesScanned} files (${fmtBytes(result.risk.bytesScanned)}) and found nothing.</p>`,
      `  <p class="muted">A clean scan is not a proof of safety. It means the catalogued patterns did not match. <a href="${docHref(chrome, 'scan-rules')}">See what the scan looks for →</a></p>`,
      `</div>`,
    ].join('\n');
  } else {
    const rows = findings
      .map((f: Finding) => {
        const loc = f.line ? `${f.file}:${f.line}` : f.file;
        return [
          `<tr>`,
          `  <td data-label="Severity">${severityChip(f.severity)}</td>`,
          `  <td data-label="Rule" class="mono">${escapeHtml(f.ruleId)}</td>`,
          `  <td data-label="Location" class="mono loc">${escapeHtml(loc)}</td>`,
          `  <td data-label="Finding"><strong>${escapeHtml(f.title)}</strong><span class="finding-msg">${escapeHtml(f.message)}</span></td>`,
          `  <td data-label="Evidence">${f.evidence ? `<code class="evidence">${escapeHtml(truncate(f.evidence, 140))}</code>` : '<span class="muted">—</span>'}</td>`,
          `</tr>`,
        ].join('\n');
      })
      .join('\n');
    inner = [
      `<div class="table-wrap">`,
      `  <table class="ledger-table">`,
      `    <thead><tr><th scope="col">Severity</th><th scope="col">Rule</th><th scope="col">Location</th><th scope="col">Finding</th><th scope="col">Evidence</th></tr></thead>`,
      `    <tbody>`,
      rows,
      `    </tbody>`,
      `  </table>`,
      `</div>`,
    ].join('\n');
  }
  return [
    `<section class="band band-tight" aria-labelledby="findings-title">`,
    `  <div class="container">`,
    `    <div class="ledger panel">`,
    `      ${regMarks()}`,
    `      <header class="ledger-head">`,
    `        <div><p class="eyebrow eyebrow-tight">Findings ledger</p><h2 id="findings-title">What the static scan found</h2></div>`,
    `        <p class="ledger-count">${findings.length} ${findings.length === 1 ? 'finding' : 'findings'} · risk ${escapeHtml(result.risk.level)}</p>`,
    `      </header>`,
    inner,
    `    </div>`,
    `  </div>`,
    `</section>`,
  ].join('\n');
}

function tasksSection(result: ResultDocument): string {
  const rows = result.tasks
    .map((t: ResultTask) => {
      const ci =
        t.baseline.runs > 0 && t.skill.runs > 0
          ? newcombeDifference(t.skill.successes, t.skill.runs, t.baseline.successes, t.baseline.runs)
          : null;
      const ciText = ci ? `[${signed(ci.ciLowPp)}, ${signed(ci.ciHighPp)}]` : '—';
      return [
        `<tr class="task-row">`,
        `  <td class="task-cell" data-label="Task"><span class="task-title">${escapeHtml(t.title)}</span><span class="task-id mono">${escapeHtml(t.id)}</span></td>`,
        `  <td data-label="Category">${tag(t.category)}</td>`,
        `  <td class="task-goal" data-label="Goal">${escapeHtml(t.goal)}</td>`,
        `  <td class="mono task-rates" data-label="Without → with">${t.baseline.successes}/${t.baseline.runs} <span class="arrow" aria-hidden="true">→</span> ${t.skill.successes}/${t.skill.runs}</td>`,
        `  <td class="mono task-delta" data-label="Delta"><span class="${deltaClass(t.deltaPp)}">${pp(t.deltaPp)}</span></td>`,
        `  <td class="task-ci" data-label="95% CI"><div class="task-ci-inner">${taskCiBarSvg({ successes: t.baseline.successes, runs: t.baseline.runs }, { successes: t.skill.successes, runs: t.skill.runs })}<span class="task-ci-text mono">${ciText}</span></div></td>`,
        `</tr>`,
      ].join('\n');
    })
    .join('\n');
  return [
    `<section class="band" id="tasks" aria-labelledby="tasks-title">`,
    `  <div class="container">`,
    `    ${sectionHead('Tasks', 'The same tasks, the same model. <em>Only the skill differs.</em>', 'Each task is a small real job with an automated check. Success is decided by the check, never by reading the skill’s wording. The interval on each row is that task’s own 95% CI on the difference.')}`,
    `    <div class="table-wrap">`,
    `      <table class="tasks-table">`,
    `        <thead><tr><th scope="col">Task</th><th scope="col">Category</th><th scope="col">Goal</th><th scope="col">Without → with</th><th scope="col">Delta</th><th scope="col">95% CI</th></tr></thead>`,
    `        <tbody>`,
    rows,
    `        </tbody>`,
    `      </table>`,
    `    </div>`,
    `  </div>`,
    `</section>`,
  ].join('\n');
}

function notesSection(result: ResultDocument): string {
  const strengths = result.score.strengths.length
    ? result.score.strengths
    : ['No strengths noted from this run.'];
  const fixes = result.score.fixes.length ? result.score.fixes : ['No fixes suggested from this run.'];
  return [
    `<section class="band band-alt" aria-labelledby="notes-title">`,
    `  <div class="container">`,
    `    ${sectionHead('Verdict notes', 'What works. <em>What to change.</em>', 'A low score is not an insult. The report says what to change, not just a grade.')}`,
    `    <div class="notes-grid">`,
    `      <div class="notes-card notes-good">`,
    `        <h3><span class="notes-mark" aria-hidden="true">+</span>Strengths</h3>`,
    `        <ul>${strengths.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>`,
    `      </div>`,
    `      <div class="notes-card notes-fix">`,
    `        <h3><span class="notes-mark" aria-hidden="true">→</span>What to fix</h3>`,
    `        <ul>${fixes.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>`,
    `      </div>`,
    `    </div>`,
    `  </div>`,
    `</section>`,
  ].join('\n');
}

function badgeSection(result: ResultDocument): string {
  const path = pathOf(result);
  const snippet = badgeMarkdown(result);
  const alt = `Skillproof badge: grade ${result.score.grade}${result.engine.simulated ? ' (demo)' : ''}`;
  return [
    `<section class="band" id="badge" aria-labelledby="badge-title">`,
    `  <div class="container">`,
    `    ${sectionHead('The badge', 'Put the badge <em>in your README.</em>', 'One line of markdown. It links to this page, with the raw runs, so readers can check the claim instead of trusting it.')}`,
    `    <div class="badge-grid">`,
    `      <div class="badge-card badge-card-light">`,
    `        <p class="badge-card-label">On light paper</p>`,
    `        <div class="badge-stage"><img src="/badge/${path}.svg" alt="${escapeHtml(alt)}" loading="lazy"></div>`,
    `      </div>`,
    `      <div class="badge-card badge-card-dark">`,
    `        <p class="badge-card-label">On a dark GitHub README</p>`,
    `        <div class="badge-stage"><img src="/badge/${path}.svg" alt="" loading="lazy"></div>`,
    `      </div>`,
    `      <div class="badge-copy">`,
    `        <div class="codeblock codeblock-inline">`,
    `          <div class="codeblock-bar"><span class="codeblock-lang">markdown</span><button class="copy-btn codeblock-copy" type="button" data-copy="${escapeHtml(snippet)}" aria-label="Copy badge markdown">Copy</button></div>`,
    `          <pre><code>${escapeHtml(snippet)}</code></pre>`,
    `        </div>`,
    `        <dl class="link-list">`,
    `          <div><dt>Badge SVG</dt><dd><code>/badge/${path}.svg</code></dd></div>`,
    `          <div><dt>Shields endpoint</dt><dd><code>/badge/${path}.json</code></dd></div>`,
    `          <div><dt>Result JSON</dt><dd><a href="/s/${path}/result.json"><code>/s/${path}/result.json</code></a></dd></div>`,
    `          <div><dt>Page</dt><dd><a href="${escapeHtml(result.badges.page)}">${escapeHtml(result.badges.page)}</a></dd></div>`,
    `        </dl>`,
    `      </div>`,
    `    </div>`,
    `  </div>`,
    `</section>`,
  ].join('\n');
}

function rawRunsSection(result: ResultDocument, chrome: Chrome): string {
  const path = pathOf(result);
  const rows = result.runs
    .map((run) => {
      const side = run.side === 'skill' ? 'skill' : 'baseline';
      const flags = run.cheatFlags.length
        ? run.cheatFlags.map((f) => `${f.kind}: ${f.detail}`).join('; ')
        : '—';
      const logText = run.log && run.log.length > 0 ? run.log : run.error ?? '(no log)';
      return [
        `<tr class="raw-row raw-${side}">`,
        `  <td class="mono raw-task" data-label="Task">${escapeHtml(run.taskId)}</td>`,
        `  <td data-label="Side"><span class="side-chip side-${side}">${side}</span></td>`,
        `  <td class="mono" data-label="Run">${run.run}</td>`,
        `  <td data-label="Pass">${run.success ? '<span class="pass pass-yes"><span aria-hidden="true">✓</span> yes</span>' : '<span class="pass pass-no"><span aria-hidden="true">✗</span> no</span>'}</td>`,
        `  <td class="mono num" data-label="Tokens in">${fmtInt(run.tokensIn)}</td>`,
        `  <td class="mono num" data-label="Tokens out">${fmtInt(run.tokensOut)}</td>`,
        `  <td class="mono num" data-label="Steps">${fmtInt(run.steps)}</td>`,
        `  <td class="mono num" data-label="Seconds">${seconds(run.seconds)}</td>`,
        `  <td class="raw-flags" data-label="Flags">${escapeHtml(flags)}${run.timedOut ? ' <span class="delta delta-down">timed out</span>' : ''}</td>`,
        `  <td class="raw-log" data-label="Log"><details class="log-details"><summary>View log</summary><pre>${escapeHtml(logText)}</pre></details></td>`,
        `</tr>`,
      ].join('\n');
    })
    .join('\n');
  return [
    `<section class="band band-alt" id="raw-runs" aria-labelledby="raw-title">`,
    `  <div class="container">`,
    `    ${sectionHead('Raw runs', 'Recompute it <em>yourself.</em>', 'Every run is here: task, side, pass or fail, tokens, steps, seconds, flags and the log. The score never hides the data.')}`,
    `    <div class="table-wrap raw-wrap">`,
    `      <table class="raw-table">`,
    `        <thead><tr><th scope="col">Task</th><th scope="col">Side</th><th scope="col">Run</th><th scope="col">Pass</th><th scope="col">Tokens in</th><th scope="col">Tokens out</th><th scope="col">Steps</th><th scope="col">Seconds</th><th scope="col">Flags</th><th scope="col">Log</th></tr></thead>`,
    `        <tbody>`,
    rows,
    `        </tbody>`,
    `      </table>`,
    `    </div>`,
    `    <div class="raw-foot">`,
    `      <p>Recompute the score: <a href="${docHref(chrome, 'scoring')}">score model and statistics</a> · <a href="${docHref(chrome, 'result-format')}">result format</a> · <a href="/schema/result.schema.json">JSON Schema</a></p>`,
    `      <a class="btn btn-ghost btn-sm" href="/s/${path}/result.json">Download result.json</a>`,
    `    </div>`,
    `  </div>`,
    `</section>`,
  ].join('\n');
}

export function renderResultPage(result: ResultDocument, chrome: Chrome): string {
  const path = pathOf(result);
  const category = result.tasks[0]?.category ?? 'coding';
  const score = result.score;
  const title = `${result.skill.name} — ${score.grade} (${score.total}/100)`;
  const description = truncate(
    `${result.skill.name} scored ${score.total}/100, grade ${score.grade}. ${score.headline}, risk ${result.risk.level}. ${result.skill.description}`,
    158,
  );
  const body = [
    verdictPanel(result, chrome),
    `<section class="band band-tight band-instruments" aria-label="Scorecard readings">`,
    `  <div class="container">`,
    `    <div class="instrument-grid">`,
    impactPanel(result),
    costPanel(result),
    riskPanel(result, chrome),
    `    </div>`,
    `  </div>`,
    `</section>`,
    findingsLedger(result, chrome),
    tasksSection(result),
    notesSection(result),
    badgeSection(result),
    rawRunsSection(result, chrome),
    ctaBand(chrome),
  ].join('\n');

  return layout(
    {
      title,
      description,
      path: `/s/${path}/`,
      ogType: 'article',
      bodyClass: `page-result cat-${category}`,
    },
    body,
    chrome,
  );
}

export { pathOf as resultPath };
