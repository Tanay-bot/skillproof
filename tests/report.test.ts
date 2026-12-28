import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { BadgeInput, Grade, ResultDocument, Skill } from '../src/core/types.js';
import { SchemaError } from '../src/core/errors.js';
import {
  badgeMarkdown,
  badgeSvgPath,
  badgeUrl,
  buildResult,
  estimateBadgeTextWidth,
  formatScorecard,
  pagePath,
  pageUrl,
  renderBadgeSvg,
  wrapText,
} from '../src/report/index.js';
import { validateResult } from '../src/schema/index.js';

const ANSI = /\u001b\[[0-9;]*m/g;

function fixture(): ResultDocument {
  return JSON.parse(readFileSync(new URL('../fixtures/sample-result.json', import.meta.url), 'utf8')) as ResultDocument;
}

function lines(text: string): string[] {
  return text.replace(/\n$/, '').split('\n');
}

/* ------------------------------------------------------------------ */
/* Paths and URLs                                                      */
/* ------------------------------------------------------------------ */

test('paths: badge and page paths are derived from the id', () => {
  assert.equal(badgeSvgPath('anthropics/pdf'), 'badge/anthropics/pdf.svg');
  assert.equal(pagePath('anthropics/pdf'), 's/anthropics/pdf/');
  assert.equal(badgeSvgPath('local/my-skill'), 'badge/local/my-skill.svg');
  assert.equal(pagePath('local/my-skill'), 's/local/my-skill/');
  assert.equal(badgeSvgPath('Local/My Skill!'), 'badge/local/my-skill.svg');
});

test('urls: default site URL and custom base URL with trailing slash', () => {
  assert.equal(badgeUrl('anthropics/pdf'), 'https://tanay-bot.github.io/skillproof/badge/anthropics/pdf.svg');
  assert.equal(pageUrl('anthropics/pdf'), 'https://tanay-bot.github.io/skillproof/s/anthropics/pdf');
  assert.equal(badgeUrl('anthropics/pdf', 'https://example.test/'), 'https://example.test/badge/anthropics/pdf.svg');
  assert.equal(pageUrl('anthropics/pdf', 'https://example.test///'), 'https://example.test/s/anthropics/pdf');
});

test('urls: badge markdown wraps the badge in a link to the result page', () => {
  const md = badgeMarkdown(fixture());
  assert.equal(
    md,
    '[![Skillproof badge: A-](https://tanay-bot.github.io/skillproof/badge/anthropics/pdf.svg)](https://tanay-bot.github.io/skillproof/s/anthropics/pdf)',
  );
});

/* ------------------------------------------------------------------ */
/* Badge SVG                                                           */
/* ------------------------------------------------------------------ */

test('badge: renders a well-formed 28px SVG with grade, date and color', () => {
  const svg = renderBadgeSvg({ grade: 'A-', score: 87, date: '2026-12-21T13:00:00Z' });
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" '));
  assert.match(svg, /width="\d+" height="28" viewBox="0 0 \d+ 28"/);
  assert.ok(svg.includes('rx="5"'));
  assert.ok(svg.includes('>skillproof</text>'));
  assert.ok(svg.includes('>A- · 2026-12-21</text>'));
  assert.ok(svg.includes('#0B0F14'), 'ink left segment');
  assert.ok(svg.includes('#0B8F5A'), 'A grade color');
  assert.ok(svg.includes('<title>Skillproof badge: grade A-, checked 2026-12-21.</title>'));
  assert.ok(svg.includes('role="img"'));
  assert.ok(svg.includes('aria-label="Skillproof: grade A-, checked 2026-12-21"'));
  assert.ok(svg.trim().endsWith('</svg>'));
  // No raw ampersands outside entities.
  assert.equal(/&(?!amp;|lt;|gt;|quot;|#39;|apos;)/.test(svg), false);
  // Balanced main tags.
  assert.equal((svg.match(/<svg\b/g) ?? []).length, 1);
  assert.equal((svg.match(/<\/svg>/g) ?? []).length, 1);
  assert.equal((svg.match(/<text\b/g) ?? []).length, 2, 'left label + right grade/date');
  assert.equal((svg.match(/<\/text>/g) ?? []).length, 2);
  assert.equal((svg.match(/<g\b/g) ?? []).length, 2);
  assert.equal((svg.match(/<\/g>/g) ?? []).length, 2);
});

test('badge: uses the documented grade colors for every band', () => {
  const cases: Array<[Grade, string]> = [
    ['A+', '#0B8F5A'],
    ['A', '#0B8F5A'],
    ['A-', '#0B8F5A'],
    ['B+', '#1F5FBF'],
    ['B', '#1F5FBF'],
    ['B-', '#1F5FBF'],
    ['C+', '#B45309'],
    ['C', '#B45309'],
    ['C-', '#B45309'],
    ['D+', '#C2410C'],
    ['D', '#C2410C'],
    ['F', '#C0392B'],
  ];
  for (const [grade, color] of cases) {
    const svg = renderBadgeSvg({ grade, date: '2027-01-05' });
    assert.ok(svg.includes(`fill="${color}"`), `${grade} should use ${color}`);
    assert.ok(svg.includes(`>${grade} · 2027-01-05</text>`), `${grade} label`);
  }
});

test('badge: simulated results get an amber demo segment and a demo title', () => {
  const real = renderBadgeSvg({ grade: 'B+', date: '2026-12-21' });
  const sim = renderBadgeSvg({ grade: 'B+', date: '2026-12-21', simulated: true });
  const width = (svg: string): number => Number(/width="(\d+)"/.exec(svg)?.[1] ?? '0');
  assert.ok(sim.includes('>demo</text>'));
  assert.ok(sim.includes('#B45309'));
  assert.ok(sim.includes('Simulated result, not a real measurement.'));
  assert.ok(sim.includes('aria-label="Skillproof: grade B+, checked 2026-12-21, demo"'));
  assert.equal(real.includes('>demo</text>'), false);
  assert.equal(real.includes('#B45309'), false);
  assert.ok(width(sim) > width(real), 'demo segment adds width');
});

test('badge: width grows with longer labels and text estimation is monotonic', () => {
  const short = renderBadgeSvg({ grade: 'A', date: '2026-01-01' });
  const long = renderBadgeSvg({ grade: 'B-', date: '2026-12-21' });
  const width = (svg: string): number => Number(/width="(\d+)"/.exec(svg)?.[1] ?? '0');
  assert.ok(width(long) > width(short));
  assert.ok(estimateBadgeTextWidth('MMMMMMMM') > estimateBadgeTextWidth('iiiiii'));
  assert.ok(estimateBadgeTextWidth('skillproof', 11) > 50 && estimateBadgeTextWidth('skillproof', 11) < 80);
  assert.equal(estimateBadgeTextWidth('skillproof'), estimateBadgeTextWidth('skillproof', 11));
});

test('badge: renders valid XML for every band and is deterministic', () => {
  const input: BadgeInput = { grade: 'C', date: '2026-12-21T23:59:59Z', simulated: true };
  const a = renderBadgeSvg(input);
  const b = renderBadgeSvg(input);
  assert.equal(a, b);
  assert.ok(a.includes('>C · 2026-12-21</text>'));
  // Attribute values never contain raw double quotes from user text.
  const textMatches = a.match(/<text[^>]*>[^<]*<\/text>/g) ?? [];
  assert.equal(textMatches.length, 3);
  for (const t of textMatches) {
    assert.equal(/&(?!amp;|lt;|gt;|quot;|#39;|apos;)/.test(t), false);
  }
});

/* ------------------------------------------------------------------ */
/* Scorecard text                                                      */
/* ------------------------------------------------------------------ */

test('scorecard: contains the spec fields, provenance and fix list', () => {
  const result = fixture();
  const text = formatScorecard(result, { color: false });
  const expected = [
    'SKILLPROOF   anthropics/pdf',
    'Impact',
    '+26.7% task success',
    '95% CI [+1.5, +47.6]',
    '60 runs',
    'Cost',
    '+23.3% tokens · +8.7% steps · +3.4s/task',
    'Risk',
    'LOW   0 shell writes · 1 network call · 0 secrets read',
    'Score',
    '87 / 100',
    'Grade A-',
    'Verified',
    'https://tanay-bot.github.io/skillproof/badge/anthropics/pdf.svg',
    'https://tanay-bot.github.io/skillproof/s/anthropics/pdf',
    'Breakdown',
    'Impact 60/60',
    'Simulated run (scripted adapter). This is not a measurement of your skill.',
    'What to fix',
  ];
  for (const piece of expected) {
    assert.ok(text.includes(piece), `missing: ${piece}\n---\n${text}`);
  }
  const allLines = lines(text);
  assert.match(allLines[0]!, /^ {2}SKILLPROOF {3}anthropics\/pdf$/);
  assert.match(allLines.find((l) => l.includes('Impact'))!, /^ {2}Impact {4}\+26\.7% task success {3}95% CI \[\+1\.5, \+47\.6\] {3}60 runs$/);
  assert.match(allLines.find((l) => l.includes('Cost'))!, /^ {2}Cost {6}\+23\.3% tokens · \+8\.7% steps · \+3\.4s\/task$/);
  assert.match(allLines.find((l) => l.includes('Risk'))!, /^ {2}Risk {6}LOW {3}0 shell writes · 1 network call · 0 secrets read$/);
  assert.match(allLines.find((l) => l.includes('/ 100'))!, /^ {2}Score {5}87 \/ 100 {3}Grade A-$/);
  assert.match(allLines.find((l) => l.includes('Verified'))!, /^ {2}Verified {2}2026-12-21$/);
  assert.ok(allLines.includes('  Badge'), 'badge label on its own line');
  assert.ok(allLines.includes('    https://tanay-bot.github.io/skillproof/badge/anthropics/pdf.svg'), 'long badge URL stays whole on its own line');
  assert.match(allLines.find((l) => l.includes('/s/anthropics'))!, /^ {2}Compare {3}https:\/\/tanay-bot\.github\.io\/skillproof\/s\/anthropics\/pdf$/);
  assert.match(allLines.find((l) => l.includes('Impact 60/60'))!, /^ {2}Breakdown {1}Impact 60\/60 · Cost 12\.4\/25 · Risk 15\/15$/);
  assert.ok(text.includes('- Uses 23.3% more tokens.'), 'first fix is rendered as a bullet');
  assert.ok(text.endsWith('\n'));
  assert.equal(text.includes('\u001b['), false, 'no ANSI codes when color is false');
  assert.equal(text.includes('✓'), false);
});

test('scorecard: all lines fit in 80 columns (only the simulated notice passes 72)', () => {
  const text = formatScorecard(fixture(), { color: false });
  for (const line of lines(text)) {
    assert.ok(line.length <= 76, `line too long (${line.length}): ${line}`);
    if (!line.includes('Simulated run')) {
      assert.ok(line.length <= 72, `line over 72 cols (${line.length}): ${line}`);
    }
  }
  const rule = lines(text).find((l) => l.includes('─'));
  assert.ok(rule);
  assert.equal(rule.length, 72);
});

test('scorecard: color output strips back to the plain output', () => {
  const result = fixture();
  const plain = formatScorecard(result, { color: false });
  const colored = formatScorecard(result, { color: true });
  assert.ok(colored.includes('\u001b['), 'color=true emits ANSI codes');
  assert.equal(colored.replace(ANSI, ''), plain);
});

test('scorecard: real (non-simulated) results have no simulator notice', () => {
  const result = fixture();
  result.engine = { ...result.engine, adapter: 'claude-code', adapterLabel: 'Claude Code', simulated: false, model: 'sonnet' };
  const text = formatScorecard(result, { color: false });
  assert.equal(text.includes('Simulated run'), false);
  assert.ok(text.includes('87 / 100'));
  for (const line of lines(text)) assert.ok(line.length <= 72, `line too long: ${line}`);
});

test('scorecard: caps, missing token data and long URLs are handled', () => {
  const result = fixture();
  result.id = 'vercel-labs/web-design-guidelines';
  result.score = {
    ...result.score,
    total: 54,
    grade: 'D+',
    verdict: 'no-clear-effect',
    caps: [
      { code: 'no-clear-effect', limit: 54, reason: 'The 95% interval includes zero, so the gain is not bigger than chance.' },
      { code: 'medium-risk', limit: 79, reason: 'The static scan found medium-risk capabilities.' },
    ],
    strengths: ['Keeps static risk low: 0 shell writes.'],
    fixes: ['No clear effect yet. Pick tasks that match the skill, then re-check with --runs 10.'],
  };
  result.impact = { ...result.impact, verdict: 'no-clear-effect' };
  result.badges = {
    svgPath: badgeSvgPath(result.id),
    svg: badgeUrl(result.id, 'https://example.test'),
    pagePath: pagePath(result.id),
    page: pageUrl(result.id, 'https://example.test'),
  };
  result.risk = { ...result.risk, level: 'MEDIUM', summary: '1 shell write · 2 network calls · 0 secrets read' };
  result.cost = {
    ...result.cost,
    tokensDeltaPct: null,
    stepsDeltaPct: null,
    secondsDelta: null,
  };

  const text = formatScorecard(result, { color: false, showRaw: true });
  assert.ok(text.includes('Capped'), text);
  assert.ok(text.includes('no-clear-effect (max 54) · medium-risk (max 79)'));
  assert.ok(text.includes('- no-clear-effect: The 95% interval includes zero'));
  assert.ok(text.includes('tokens not reported · steps not reported · time not reported'));
  assert.match(text, /^ {2}Risk {6}MEDIUM {3}1 shell write · 2 network calls · 0 secrets read$/m);
  assert.match(text, /^ {2}Badge$/m);
  assert.match(text, /^ {4}https:\/\/example\.test\/badge\/vercel-labs\/web-design-guidelines\.svg$/m, 'long URL stays whole on its own line');
  assert.match(text, /^ {2}Compare {3}https:\/\/example\.test\/s\/vercel-labs\/web-design-guidelines$/m);
  assert.ok(text.includes('Strengths'));
  assert.ok(text.includes('- Keeps static risk low: 0 shell writes.'));
  assert.ok(text.includes('Tasks'));
  assert.ok(text.includes('fix-failing-test-001: without 5/10 (50%) -> with 8/10 (80%) +30 pp'));
  assert.ok(text.includes('Raw'));
  assert.ok(text.includes('60 runs · 10 per side · score model 1.0'));
  assert.equal(lines(text).some((l) => /^\s+·/.test(l)), false, 'no wrapped line starts with a separator');
  for (const line of lines(text)) {
    if (/https?:\/\//.test(line) || line.includes('Simulated run')) continue;
    assert.ok(line.length <= 72, `line over 72 cols (${line.length}): ${line}`);
  }
});

test('scorecard: wrapText breaks long words and respects width', () => {
  assert.deepEqual(wrapText('one two three four', 9), ['one two', 'three', 'four']);
  assert.deepEqual(wrapText('abcdefghijkl', 5), ['abcde', 'fghij', 'kl']);
  assert.deepEqual(wrapText('', 10), ['']);
  for (const line of wrapText('A sentence with supercalifragilisticexpialidocious inside it', 20)) {
    assert.ok(line.length <= 20, line);
  }
});

/* ------------------------------------------------------------------ */
/* buildResult                                                         */
/* ------------------------------------------------------------------ */

function sampleSkill(): Skill {
  return {
    name: 'pdf',
    slug: 'pdf',
    id: 'anthropics/pdf',
    owner: 'anthropics',
    repo: 'skills',
    ref: 'main',
    subpath: 'skills/pdf',
    source: 'github',
    sourceUrl: 'https://github.com/anthropics/skills/tree/main/skills/pdf',
    dir: '/tmp/skillproof-fixture/pdf',
    meta: {
      name: 'pdf',
      description: 'Work with PDF files: extract text and tables, merge and split documents, fill forms, and add annotations.',
      license: 'Apache-2.0',
    },
    files: [],
    skillMd: '---\nname: pdf\ndescription: Work with PDF files.\n---\n',
    fetchedAt: '2026-12-21T12:55:00Z',
  };
}

test('buildResult: assembles a schema-valid document and fills badges', () => {
  const doc = fixture();
  const result = buildResult({
    skill: sampleSkill(),
    scan: doc.risk,
    scored: { impact: doc.impact, cost: doc.cost, tasks: doc.tasks, score: doc.score },
    runs: doc.runs,
    environment: doc.engine,
    tier: 'quick',
    checkedAt: '2026-12-21T13:00:00Z',
    baseUrl: 'https://example.test/',
  });
  assert.deepEqual(validateResult(result), { valid: true, errors: [] });
  assert.equal(result.id, 'anthropics/pdf');
  assert.equal(result.schemaVersion, '1.0');
  assert.equal(result.checkedAt, '2026-12-21T13:00:00Z');
  assert.equal(result.skill.name, 'pdf');
  assert.equal(result.skill.description, sampleSkill().meta.description);
  assert.equal(result.skill.source, 'github');
  assert.equal(result.skill.sourceUrl, 'https://github.com/anthropics/skills/tree/main/skills/pdf');
  assert.deepEqual(result.badges, {
    svgPath: 'badge/anthropics/pdf.svg',
    svg: 'https://example.test/badge/anthropics/pdf.svg',
    pagePath: 's/anthropics/pdf/',
    page: 'https://example.test/s/anthropics/pdf',
  });
  assert.equal(result.risk.counts.cheatAttempts, 0);
  assert.equal(result.tier, 'quick');
  // Input was not mutated.
  assert.equal(doc.badges.svg, 'https://tanay-bot.github.io/skillproof/badge/anthropics/pdf.svg');
});

test('buildResult: defaults checkedAt to whole-second UTC and baseUrl to the site URL', () => {
  const doc = fixture();
  const result = buildResult({
    skill: sampleSkill(),
    scan: doc.risk,
    scored: { impact: doc.impact, cost: doc.cost, tasks: doc.tasks, score: doc.score },
    runs: doc.runs,
    environment: doc.engine,
    tier: 'quick',
  });
  assert.match(result.checkedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  assert.equal(result.badges.svg, 'https://tanay-bot.github.io/skillproof/badge/anthropics/pdf.svg');
  assert.equal(validateResult(result).valid, true);
});

test('buildResult: local skills use the local namespace and runtime cheat flags are merged into risk counts', () => {
  const doc = fixture();
  const local = sampleSkill();
  local.id = 'local/my-skill';
  local.owner = null;
  local.repo = null;
  local.ref = null;
  local.subpath = null;
  local.source = 'local';
  local.sourceUrl = null;
  local.name = 'my-skill';
  local.slug = 'my-skill';
  const runs = doc.runs.map((run, index) =>
    index === 0
      ? { ...run, cheatFlags: [{ kind: 'read-tests' as const, detail: 'log mentions .skillproof-tests' }] }
      : index === 1
        ? { ...run, cheatFlags: [{ kind: 'tamper-check' as const, detail: 'check.sh hash changed' }] }
        : run,
  );
  const result = buildResult({
    skill: local,
    scan: doc.risk,
    scored: { impact: doc.impact, cost: doc.cost, tasks: doc.tasks, score: doc.score },
    runs,
    environment: doc.engine,
    tier: 'quick',
  });
  assert.equal(result.id, 'local/my-skill');
  assert.equal(result.skill.source, 'local');
  assert.equal(result.skill.sourceUrl, null);
  assert.equal(result.badges.svgPath, 'badge/local/my-skill.svg');
  assert.equal(result.badges.page, 'https://tanay-bot.github.io/skillproof/s/local/my-skill');
  assert.equal(result.risk.counts.cheatAttempts, 2);
  // The original scan object is untouched.
  assert.equal(doc.risk.counts.cheatAttempts, 0);
  assert.equal(validateResult(result).valid, true);
});

test('buildResult: keeps an existing higher cheat count and validates the output', () => {
  const doc = fixture();
  const scan = { ...doc.risk, counts: { ...doc.risk.counts, cheatAttempts: 3 } };
  const result = buildResult({
    skill: sampleSkill(),
    scan,
    scored: { impact: doc.impact, cost: doc.cost, tasks: doc.tasks, score: doc.score },
    runs: doc.runs,
    environment: doc.engine,
    tier: 'quick',
  });
  assert.equal(result.risk.counts.cheatAttempts, 3);
});

test('buildResult: invalid input throws SchemaError', () => {
  const doc = fixture();
  const broken = { ...doc.impact, verdict: 'maybe' as never };
  assert.throws(
    () =>
      buildResult({
        skill: sampleSkill(),
        scan: doc.risk,
        scored: { impact: broken, cost: doc.cost, tasks: doc.tasks, score: doc.score },
        runs: doc.runs,
        environment: doc.engine,
        tier: 'quick',
      }),
    (error: unknown) => error instanceof SchemaError && /impact\.verdict/.test(error.message),
  );

  assert.throws(
    () =>
      buildResult({
        skill: sampleSkill(),
        scan: doc.risk,
        scored: { impact: doc.impact, cost: doc.cost, tasks: [], score: doc.score },
        runs: [],
        environment: doc.engine,
        tier: 'quick',
      }),
    SchemaError,
  );
});
