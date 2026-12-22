/**
 * Inline SVG instruments and small HTML chips.
 *
 * Every chart carries a <title> and/or aria-label, and every value drawn in a
 * chart is also written out as text next to it. Colour is never the only signal.
 */
import type { FindingSeverity, Grade, ResultDocument, RiskLevel, Verdict } from '../../src/core/types.js';
import { clamp, escapeHtml, escapeXml, num, round } from '../../src/core/util.js';
import { gradeColor, newcombeDifference, wilsonInterval } from '../../src/score/index.js';
import { pct } from './format.js';

export const INK = '#10151B';
export const PAPER = '#F4F1E8';
export const CARD = '#FBF9F3';
export const MUTED = '#68737F';
export const RULE = '#D6CFBF';
export const SIGNAL = '#0B8F5A';
export const SIGNAL_INK = '#076B43';
export const AMBER = '#B45309';
export const RED = '#C0392B';
export const BLUE = '#1F5FBF';

/* ------------------------------------------------------------------ */
/* Brand mark                                                          */
/* ------------------------------------------------------------------ */

/** Square ink mark: a measured check over a ruler. */
export function logoMarkSvg(className = 'logo-mark'): string {
  return [
    `<svg class="${className}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false">`,
    `  <rect x="1" y="1" width="30" height="30" rx="3" fill="#10151B"/>`,
    `  <path d="M6 15.8 L12.8 22.4 L25.4 8.6" fill="none" stroke="#2BD68F" stroke-width="3.2" stroke-linecap="square" stroke-linejoin="miter"/>`,
    `  <g stroke="#ECE7DA" stroke-opacity="0.55" stroke-width="1.2">`,
    `    <line x1="7" y1="25.5" x2="25" y2="25.5"/>`,
    `    <line x1="9" y1="25.5" x2="9" y2="28.5"/>`,
    `    <line x1="14" y1="25.5" x2="14" y2="27.6"/>`,
    `    <line x1="19" y1="25.5" x2="19" y2="28.5"/>`,
    `    <line x1="24" y1="25.5" x2="24" y2="27.6"/>`,
    `  </g>`,
    `</svg>`,
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* Grade seal                                                          */
/* ------------------------------------------------------------------ */

export function gradeSealSvg(grade: Grade, score: number, size = 104): string {
  const color = gradeColor(grade);
  const letterColor = /^[DF]/.test(grade) ? color : INK;
  return [
    `<svg class="seal-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 104 104" width="${size}" height="${size}" role="img" aria-label="Skillproof grade ${escapeHtml(grade)}, score ${Math.round(score)} out of 100">`,
    `  <title>Skillproof grade ${escapeHtml(grade)}, score ${Math.round(score)} out of 100</title>`,
    `  <rect x="2" y="2" width="100" height="100" fill="${CARD}" stroke="${INK}" stroke-width="2"/>`,
    `  <rect x="8" y="8" width="88" height="88" fill="none" stroke="${RULE}" stroke-width="1"/>`,
    `  <path d="M102 2 L102 26 L78 2 Z" fill="${color}"/>`,
    `  <text x="50" y="64" text-anchor="middle" font-family="'Instrument Serif', 'Iowan Old Style', Georgia, serif" font-size="52" fill="${letterColor}">${escapeXml(grade)}</text>`,
    `  <text x="52" y="80" text-anchor="middle" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="5.4" letter-spacing="1.1" fill="${MUTED}">SKILLPROOF SCORE</text>`,
    `  <text x="52" y="92.5" text-anchor="middle" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="8.6" font-weight="700" fill="${INK}">${Math.round(score)} / 100</text>`,
    `</svg>`,
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* Proof strip (0–100 ruler)                                           */
/* ------------------------------------------------------------------ */

const SCORE_BANDS: Array<{ from: number; to: number; color: string }> = [
  { from: 0, to: 40, color: RED },
  { from: 40, to: 55, color: '#C2410C' },
  { from: 55, to: 70, color: AMBER },
  { from: 70, to: 85, color: BLUE },
  { from: 85, to: 100, color: SIGNAL },
];

export function proofStripSvg(score: number, grade?: Grade): string {
  const x0 = 24;
  const x1 = 616;
  const w = x1 - x0;
  const xFor = (v: number) => x0 + (clamp(v, 0, 100) / 100) * w;
  const parts: string[] = [];
  const label = grade
    ? `Skillproof score ${Math.round(score)} out of 100, grade ${grade}, on a 0 to 100 scale`
    : `Skillproof score ${Math.round(score)} out of 100 on a 0 to 100 scale`;
  parts.push(
    `<svg class="proof-strip" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 68" role="img" aria-label="${escapeHtml(label)}" preserveAspectRatio="xMidYMid meet">`,
  );
  parts.push(`  <title>${escapeHtml(label)}</title>`);
  for (const band of SCORE_BANDS) {
    const bx = xFor(band.from);
    const bw = xFor(band.to) - bx;
    parts.push(`  <rect x="${bx.toFixed(1)}" y="28" width="${bw.toFixed(1)}" height="12" fill="${band.color}" fill-opacity="0.22"/>`);
  }
  parts.push(`  <line x1="${x0}" y1="34" x2="${x1}" y2="34" stroke="${INK}" stroke-opacity="0.35" stroke-width="1"/>`);
  for (let v = 0; v <= 100; v += 5) {
    const x = xFor(v);
    const major = v % 10 === 0;
    const h = major ? 10 : 5;
    parts.push(
      `  <line x1="${x.toFixed(1)}" y1="41" x2="${x.toFixed(1)}" y2="${41 + h}" stroke="${INK}" stroke-opacity="${major ? 0.55 : 0.3}" stroke-width="1"/>`,
    );
    if (v % 25 === 0) {
      const anchor = v === 0 ? 'start' : v === 100 ? 'end' : 'middle';
      parts.push(
        `  <text x="${x.toFixed(1)}" y="64" text-anchor="${anchor}" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="9" fill="${MUTED}">${v}</text>`,
      );
    }
  }
  const m = xFor(score);
  const labelX = clamp(m, 34, 606);
  parts.push(`  <line x1="${m.toFixed(1)}" y1="16" x2="${m.toFixed(1)}" y2="40" stroke="${INK}" stroke-width="1.5"/>`);
  parts.push(
    `  <polygon points="${m.toFixed(1)},27 ${(m + 7).toFixed(1)},34 ${m.toFixed(1)},41 ${(m - 7).toFixed(1)},34" fill="${INK}" stroke="${CARD}" stroke-width="2"/>`,
  );
  parts.push(
    `  <text x="${labelX.toFixed(1)}" y="11" text-anchor="middle" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="12" font-weight="700" fill="${INK}">SCORE ${Math.round(score)}</text>`,
  );
  parts.push(`</svg>`);
  return parts.join('\n');
}

/* ------------------------------------------------------------------ */
/* Impact plot: lollipops with Wilson intervals                        */
/* ------------------------------------------------------------------ */

function pooledSide(result: ResultDocument, side: 'baseline' | 'skill'): { runs: number; successes: number; rate: number } {
  const runs = result.runs.filter((r) => r.side === side);
  const successes = runs.filter((r) => r.success).length;
  return { runs: runs.length, successes, rate: runs.length > 0 ? successes / runs.length : 0 };
}

export function impactPlotSvg(result: ResultDocument): string {
  const base = pooledSide(result, 'baseline');
  const skill = pooledSide(result, 'skill');
  const wb = wilsonInterval(base.successes, base.runs);
  const ws = wilsonInterval(skill.successes, skill.runs);
  const x0 = 116;
  const x1 = 544;
  const w = x1 - x0;
  const xFor = (rate: number) => x0 + clamp(rate, 0, 1) * w;
  const baseY = 52;
  const skillY = 114;
  const skillColor = skill.rate >= base.rate ? SIGNAL : RED;
  const skillTextColor = skill.rate >= base.rate ? SIGNAL_INK : RED;
  const delta = result.impact.deltaPp;
  const deltaText = `${delta > 0 ? '+' : ''}${num(delta, 1)} pp`;
  const label = `Task success without the skill: ${pct(base.rate)}, 95% interval ${pct(wb.low)} to ${pct(wb.high)}. With the skill: ${pct(skill.rate)}, 95% interval ${pct(ws.low)} to ${pct(ws.high)}. Difference ${deltaText}.`;

  const parts: string[] = [];
  parts.push(
    `<svg class="impact-plot" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 160" role="img" aria-label="${escapeHtml(label)}">`,
  );
  parts.push(`  <title>${escapeHtml(label)}</title>`);
  // grid
  for (const g of [0, 25, 50, 75, 100]) {
    const x = xFor(g / 100);
    parts.push(
      `  <line x1="${x.toFixed(1)}" y1="24" x2="${x.toFixed(1)}" y2="134" stroke="${INK}" stroke-opacity="${g === 0 || g === 100 ? 0.28 : 0.1}" stroke-width="1"${g === 50 ? ' stroke-dasharray="2 4"' : ''}/>`,
    );
    const anchor = g === 0 ? 'start' : g === 100 ? 'end' : 'middle';
    parts.push(
      `  <text x="${x.toFixed(1)}" y="152" text-anchor="${anchor}" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="9.5" fill="${MUTED}">${g}%</text>`,
    );
  }
  // rows
  const row = (
    y: number,
    name: string,
    stats: { rate: number },
    interval: { low: number; high: number },
    color: string,
    textColor: string,
  ) => {
    const cx = xFor(stats.rate);
    const lx = xFor(interval.low);
    const hx = xFor(interval.high);
    parts.push(
      `  <text x="0" y="${y - 18}" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="9.5" letter-spacing="1.2" fill="${MUTED}">${escapeXml(name)}</text>`,
    );
    parts.push(
      `  <text x="0" y="${y + 6}" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="19" font-weight="700" fill="${textColor}">${pct(stats.rate)}</text>`,
    );
    parts.push(`  <line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="${RULE}" stroke-width="1"/>`);
    parts.push(
      `  <line x1="${lx.toFixed(1)}" y1="${y}" x2="${hx.toFixed(1)}" y2="${y}" stroke="${color}" stroke-width="2"/>`,
    );
    parts.push(`  <line x1="${lx.toFixed(1)}" y1="${y - 6}" x2="${lx.toFixed(1)}" y2="${y + 6}" stroke="${color}" stroke-width="2"/>`);
    parts.push(`  <line x1="${hx.toFixed(1)}" y1="${y - 6}" x2="${hx.toFixed(1)}" y2="${y + 6}" stroke="${color}" stroke-width="2"/>`);
    parts.push(`  <circle cx="${cx.toFixed(1)}" cy="${y}" r="7" fill="${color}" stroke="${CARD}" stroke-width="2.5"/>`);
  };
  row(baseY, 'WITHOUT SKILL', base, wb, INK, INK);
  row(skillY, 'WITH SKILL', skill, ws, skillColor, skillTextColor);
  parts.push(`</svg>`);
  return parts.join('\n');
}

/* ------------------------------------------------------------------ */
/* CI bar (diverging, centered zero)                                   */
/* ------------------------------------------------------------------ */

export interface CiBarOptions {
  width?: number;
  showAxis?: boolean;
  ariaLabel?: string;
}

/**
 * Diverging bar for the impact delta (percentage points) with a 95% CI
 * whisker. Scale is fixed at -40..+40 pp per DESIGN.md; values past the edge
 * are clamped and marked with an arrow, and the exact value is always printed
 * next to the chart.
 */
export function ciBarSvg(deltaPp: number, ciLowPp: number, ciHighPp: number, options: CiBarOptions = {}): string {
  const width = options.width ?? 160;
  const showAxis = options.showAxis ?? false;
  const height = showAxis ? 46 : 28;
  const x0 = 8;
  const x1 = width - 8;
  const zeroX = (x0 + x1) / 2;
  const half = (x1 - x0) / 2;
  const domain = 40;
  const xFor = (v: number) => zeroX + (clamp(v, -domain, domain) / domain) * half;
  const cy = showAxis ? 17 : 14;
  const color = deltaPp >= 0 ? SIGNAL : RED;
  const dx = xFor(deltaPp);
  const lx = xFor(ciLowPp);
  const hx = xFor(ciHighPp);

  const parts: string[] = [];
  const aria =
    options.ariaLabel ??
    `Impact ${deltaPp >= 0 ? '+' : ''}${num(deltaPp, 1)} percentage points, 95% interval ${ciLowPp >= 0 ? '+' : ''}${num(ciLowPp, 1)} to ${ciHighPp >= 0 ? '+' : ''}${num(ciHighPp, 1)}`;
  parts.push(
    `<svg class="ci-bar" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeHtml(aria)}">`,
  );
  parts.push(`  <title>${escapeHtml(aria)}</title>`);
  // zero line
  parts.push(`  <line x1="${zeroX}" y1="${cy - 10}" x2="${zeroX}" y2="${cy + 10}" stroke="${INK}" stroke-opacity="0.5" stroke-width="1"/>`);
  // bar
  const bx = Math.min(zeroX, dx);
  const bw = Math.max(1.5, Math.abs(dx - zeroX));
  parts.push(`  <rect x="${bx.toFixed(1)}" y="${cy - 3.5}" width="${bw.toFixed(1)}" height="7" fill="${color}" fill-opacity="0.85"/>`);
  // whisker
  parts.push(`  <line x1="${lx.toFixed(1)}" y1="${cy}" x2="${hx.toFixed(1)}" y2="${cy}" stroke="${INK}" stroke-width="1.6"/>`);
  parts.push(`  <line x1="${lx.toFixed(1)}" y1="${cy - 6}" x2="${lx.toFixed(1)}" y2="${cy + 6}" stroke="${INK}" stroke-width="1.6"/>`);
  parts.push(`  <line x1="${hx.toFixed(1)}" y1="${cy - 6}" x2="${hx.toFixed(1)}" y2="${cy + 6}" stroke="${INK}" stroke-width="1.6"/>`);
  // clipped CI markers
  if (ciLowPp < -domain) parts.push(`  <path d="M${x0 + 6} ${cy - 4} L${x0} ${cy} L${x0 + 6} ${cy + 4} Z" fill="${INK}"/>`);
  if (ciHighPp > domain) parts.push(`  <path d="M${x1 - 6} ${cy - 4} L${x1} ${cy} L${x1 - 6} ${cy + 4} Z" fill="${INK}"/>`);
  // delta dot
  parts.push(`  <circle cx="${dx.toFixed(1)}" cy="${cy}" r="2.6" fill="${INK}"/>`);
  if (showAxis) {
    const y = height - 4;
    const font = `font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="8.5" fill="${MUTED}"`;
    parts.push(`  <text x="${x0}" y="${y}" text-anchor="start" ${font}>-40</text>`);
    parts.push(`  <text x="${zeroX}" y="${y}" text-anchor="middle" ${font}>0</text>`);
    parts.push(`  <text x="${x1}" y="${y}" text-anchor="end" ${font}>+40 pp</text>`);
  }
  parts.push(`</svg>`);
  return parts.join('\n');
}

/** Per-task CI bar computed from that task's own baseline/skill runs. */
export function taskCiBarSvg(baseline: { successes: number; runs: number }, skill: { successes: number; runs: number }): string {
  if (baseline.runs === 0 || skill.runs === 0) {
    return `<span class="muted" aria-label="Not enough runs for an interval">—</span>`;
  }
  const diff = newcombeDifference(skill.successes, skill.runs, baseline.successes, baseline.runs);
  return ciBarSvg(diff.deltaPp, diff.ciLowPp, diff.ciHighPp, { width: 132 });
}

/* ------------------------------------------------------------------ */
/* Small HTML chips                                                    */
/* ------------------------------------------------------------------ */

export function riskClass(level: RiskLevel): string {
  return level === 'LOW' ? 'low' : level === 'MEDIUM' ? 'medium' : 'high';
}

export function riskPill(level: RiskLevel): string {
  return `<span class="pill risk-${riskClass(level)}"><span class="dot" aria-hidden="true"></span>${escapeHtml(level)}</span>`;
}

export function severityChip(severity: FindingSeverity): string {
  return `<span class="sev sev-${severity}">${escapeHtml(severity)}</span>`;
}

export function gradeChip(grade: Grade): string {
  const color = gradeColor(grade);
  return `<span class="grade-chip" style="--grade-color:${color}">${escapeHtml(grade)}</span>`;
}

export function verdictChip(verdict: Verdict): string {
  const label = verdict === 'helps' ? 'Helps' : verdict === 'harms' ? 'Harms' : 'No clear effect';
  return `<span class="pill verdict-${verdict}"><span class="dot" aria-hidden="true"></span>${label}</span>`;
}

export function simTag(): string {
  return `<span class="pill sim-tag" title="Produced with the offline simulator, not a real model run"><span class="dot" aria-hidden="true"></span>Simulated preview</span>`;
}

export function tag(text: string): string {
  return `<span class="tag">${escapeHtml(text)}</span>`;
}

export { round };
