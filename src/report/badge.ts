/**
 * The small README badge: flat, self-contained SVG, 28px tall, readable on
 * light and dark GitHub themes.
 *
 *   [ skillproof ][ demo ][ A- · 2026-12-21 ]
 *     ink #0B0F14   amber     grade color
 */
import type { BadgeInput, Grade } from '../core/types.js';
import { dateOnly, escapeXml } from '../core/util.js';
import { gradeColor } from '../score/index.js';

const INK = '#0B0F14';
const DEMO_AMBER = '#B45309';
const TEXT_WHITE = '#FFFFFF';
const FONT = 'Verdana,Geneva,DejaVu Sans,sans-serif';
const FONT_SIZE = 11;
const HEIGHT = 28;
const RADIUS = 5;
const PAD_X = 10;

/** Approximate rendered width in px for a short badge label (Verdana-like metrics). */
export function estimateBadgeTextWidth(text: string, fontSize: number = FONT_SIZE): number {
  let em = 0;
  for (const ch of text) {
    if (' .,:;!|\'`'.includes(ch)) em += 0.34;
    else if ('ilI'.includes(ch)) em += 0.3;
    else if ('mwMW'.includes(ch)) em += 0.92;
    else if (ch === '·') em += 0.44;
    else if (ch === '-') em += 0.42;
    else if (ch >= 'A' && ch <= 'Z') em += 0.7;
    else if (ch >= '0' && ch <= '9') em += 0.64;
    else em += 0.6;
  }
  return Math.ceil(em * fontSize);
}

function normalizeGradeColor(grade: Grade): string {
  const color = gradeColor(grade);
  if (/^#[0-9a-fA-F]{6}$/.test(color)) return color.toUpperCase();
  // Fallback map from docs/DESIGN.md if the score module returns something unexpected.
  if (grade.startsWith('A')) return '#0B8F5A';
  if (grade.startsWith('B')) return '#1F5FBF';
  if (grade.startsWith('C')) return '#B45309';
  if (grade.startsWith('D')) return '#C2410C';
  return '#C0392B';
}

/**
 * Renders the badge SVG. Deterministic for the same input.
 * Simulated results get a small amber `demo` segment so a simulated grade is
 * never mistaken for a real measurement.
 */
export function renderBadgeSvg(input: BadgeInput): string {
  const date = dateOnly(input.date);
  const gradeText = String(input.grade);
  const rightText = `${gradeText} · ${date}`;
  const simulated = input.simulated === true;

  const leftW = estimateBadgeTextWidth('skillproof') + PAD_X * 2;
  const demoW = simulated ? estimateBadgeTextWidth('demo') + PAD_X * 2 : 0;
  const rightW = estimateBadgeTextWidth(rightText) + PAD_X * 2;
  const totalW = leftW + demoW + rightW;
  const rightColor = normalizeGradeColor(input.grade);

  const title = simulated
    ? `Skillproof demo badge: grade ${gradeText}, checked ${date}. Simulated result, not a real measurement.`
    : `Skillproof badge: grade ${gradeText}, checked ${date}.`;
  const ariaLabel = simulated
    ? `Skillproof: grade ${gradeText}, checked ${date}, demo`
    : `Skillproof: grade ${gradeText}, checked ${date}`;

  const textY = 18.2;
  const leftX = leftW / 2;
  const demoX = leftW + demoW / 2;
  const rightX = leftW + demoW + rightW / 2;

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${HEIGHT}" viewBox="0 0 ${totalW} ${HEIGHT}" role="img" aria-label="${escapeXml(ariaLabel)}">`,
  );
  parts.push(`  <title>${escapeXml(title)}</title>`);
  parts.push(`  <defs>`);
  parts.push(`    <clipPath id="sp-badge-clip"><rect width="${totalW}" height="${HEIGHT}" rx="${RADIUS}" ry="${RADIUS}"/></clipPath>`);
  parts.push(`  </defs>`);
  parts.push(`  <g clip-path="url(#sp-badge-clip)">`);
  parts.push(`    <rect x="0" y="0" width="${leftW}" height="${HEIGHT}" fill="${INK}"/>`);
  if (simulated) {
    parts.push(`    <rect x="${leftW}" y="0" width="${demoW}" height="${HEIGHT}" fill="${DEMO_AMBER}"/>`);
  }
  parts.push(`    <rect x="${leftW + demoW}" y="0" width="${rightW}" height="${HEIGHT}" fill="${rightColor}"/>`);
  if (simulated) {
    parts.push(`    <rect x="${leftW}" y="0" width="1" height="${HEIGHT}" fill="${TEXT_WHITE}" fill-opacity="0.22"/>`);
  }
  parts.push(`    <rect x="${leftW + demoW}" y="0" width="1" height="${HEIGHT}" fill="${TEXT_WHITE}" fill-opacity="0.22"/>`);
  parts.push(
    `    <g font-family="${FONT}" font-size="${FONT_SIZE}" font-weight="700" fill="${TEXT_WHITE}" text-anchor="middle">`,
  );
  parts.push(`      <text x="${leftX.toFixed(1)}" y="${textY}">skillproof</text>`);
  if (simulated) {
    parts.push(`      <text x="${demoX.toFixed(1)}" y="${textY}">demo</text>`);
  }
  parts.push(`      <text x="${rightX.toFixed(1)}" y="${textY}">${escapeXml(rightText)}</text>`);
  parts.push(`    </g>`);
  parts.push(`  </g>`);
  parts.push(`</svg>`);
  return parts.join('\n') + '\n';
}
