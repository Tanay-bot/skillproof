/**
 * Human-readable scorecard for the terminal. Fits 80-column terminals:
 * all lines are at most 72 columns, except the single simulated-data notice
 * (kept on one line on purpose, 76 columns).
 *
 * No ANSI codes are emitted unless `options.color` is true.
 */
import pc from 'picocolors';
import type { Grade, ResultDocument, RiskLevel } from '../core/types.js';
import { dateOnly, num, signed } from '../core/util.js';

const WIDTH = 72;
const INDENT = '  ';
const LABEL_WIDTH = 10;
const VALUE_WIDTH = WIDTH - INDENT.length - LABEL_WIDTH; // 60
const CONTINUE = ' '.repeat(INDENT.length + LABEL_WIDTH); // 12
const RULE_PLAIN = INDENT + '─'.repeat(WIDTH - INDENT.length);

export interface ScorecardOptions {
  color?: boolean;
  /** Adds strengths, per-task lines and run totals. */
  showRaw?: boolean;
}

type Paint = (text: string) => string;

const identity: Paint = (text) => text;

/** Word-wrap plain text to `width` columns. Hard-splits words that are too long. */
export function wrapText(text: string, width: number): string[] {
  if (width <= 0) return [text];
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (current.length === 0) {
      if (word.length <= width) {
        current = word;
      } else {
        let rest = word;
        while (rest.length > width) {
          lines.push(rest.slice(0, width));
          rest = rest.slice(width);
        }
        current = rest;
      }
      continue;
    }
    if (current.length + 1 + word.length <= width) {
      current += ' ' + word;
      continue;
    }
    lines.push(current);
    if (word.length <= width) {
      current = word;
    } else {
      let rest = word;
      while (rest.length > width) {
        lines.push(rest.slice(0, width));
        rest = rest.slice(width);
      }
      current = rest;
    }
  }
  if (current.length > 0) lines.push(current);
  return lines;
}

interface Part {
  text: string;
  paint?: Paint;
}

function gradePaint(grade: Grade, c: ReturnType<typeof pc.createColors>): Paint {
  if (grade.startsWith('A')) return c.green;
  if (grade.startsWith('B')) return c.cyan;
  if (grade.startsWith('C')) return c.yellow;
  return c.red;
}

function riskPaint(level: RiskLevel, c: ReturnType<typeof pc.createColors>): Paint {
  if (level === 'LOW') return c.green;
  if (level === 'MEDIUM') return c.yellow;
  return c.red;
}

/**
 * Formats one complete scorecard. Deterministic: same input and options give
 * the same text.
 */
export function formatScorecard(result: ResultDocument, options: ScorecardOptions = {}): string {
  const color = options.color === true;
  const c = pc.createColors(color);
  const dim: Paint = color ? c.gray : identity;
  const bold: Paint = color ? c.bold : identity;
  const out: string[] = [];

  const rule = (): void => {
    out.push(dim(RULE_PLAIN));
  };

  /** `label  value` row. Long values wrap under the value column. */
  const row = (label: string, value: string, paint: Paint = identity): void => {
    const prefix = INDENT + dim(label.padEnd(LABEL_WIDTH));
    if (value.length <= VALUE_WIDTH) {
      out.push(prefix + paint(value));
      return;
    }
    const chunks = wrapText(value, VALUE_WIDTH);
    chunks.forEach((chunk, index) => {
      out.push(index === 0 ? prefix + paint(chunk) : CONTINUE + paint(chunk));
    });
  };

  /** Row built from colored parts. Falls back to one part per line when too long. */
  const partsRow = (label: string, parts: Part[], separator = '   '): void => {
    const plainLength = parts.reduce((sum, p) => sum + p.text.length, 0) + separator.length * (parts.length - 1);
    const prefix = INDENT + dim(label.padEnd(LABEL_WIDTH));
    if (plainLength <= VALUE_WIDTH) {
      out.push(prefix + parts.map((p) => (p.paint ?? identity)(p.text)).join(dim(separator)));
      return;
    }
    parts.forEach((part, index) => {
      const paint = part.paint ?? identity;
      if (index === 0) {
        out.push(prefix + paint(part.text));
      } else {
        const chunks = wrapText(part.text, VALUE_WIDTH);
        chunks.forEach((chunk) => {
          out.push(CONTINUE + paint(chunk));
        });
      }
    });
  };

  /** URLs stay whole so they can be copied. Long ones move to their own line. */
  const urlRow = (label: string, url: string): void => {
    const prefix = INDENT + dim(label.padEnd(LABEL_WIDTH));
    // Measure the plain width so ANSI codes never change the layout.
    if (INDENT.length + LABEL_WIDTH + url.length <= WIDTH) {
      out.push(prefix + c.underline(url));
    } else {
      out.push(INDENT + dim(label));
      out.push('    ' + c.underline(url));
    }
  };

  /** Bullet list with hanging indent. */
  const bullets = (items: string[], paint: Paint = identity): void => {
    const width = WIDTH - 4;
    for (const item of items) {
      const chunks = wrapText(item, width);
      chunks.forEach((chunk, index) => {
        out.push(index === 0 ? `${INDENT}- ${paint(chunk)}` : `    ${paint(chunk)}`);
      });
    }
  };

  // ---- Header -------------------------------------------------------------
  out.push(`${INDENT}${bold(c.green('SKILLPROOF'))}   ${bold(result.id)}`);
  rule();

  // ---- Impact, Cost, Risk ------------------------------------------------
  const impact = result.impact;
  const impactPaint: Paint = impact.verdict === 'helps' ? c.green : impact.verdict === 'harms' ? c.red : identity;
  const ciLabel = `${num(impact.ciLevel * 100, 0)}% CI`;
  partsRow('Impact', [
    { text: `${signed(impact.deltaPp, 1)}% task success`, paint: impactPaint },
    { text: `${ciLabel} [${signed(impact.ciLowPp, 1)}, ${signed(impact.ciHighPp, 1)}]`, paint: dim },
    { text: `${impact.totalRuns} runs` },
  ]);

  const cost = result.cost;
  const costParts: string[] = [
    cost.tokensDeltaPct === null ? 'tokens not reported' : `${signed(cost.tokensDeltaPct, 1)}% tokens`,
    cost.stepsDeltaPct === null ? 'steps not reported' : `${signed(cost.stepsDeltaPct, 1)}% steps`,
    cost.secondsDelta === null ? 'time not reported' : `${signed(cost.secondsDelta, 1)}s/task`,
  ];
  row('Cost', costParts.join(' · '));

  const risk = result.risk;
  const riskSummary = risk.summary || `${risk.counts.shellWrites} shell writes · ${risk.counts.networkCalls} network calls · ${risk.counts.secretsReads} secrets read`;
  partsRow('Risk', [
    { text: risk.level, paint: riskPaint(risk.level, c) },
    { text: riskSummary },
  ]);
  rule();

  // ---- Score, date, links ------------------------------------------------
  const score = result.score;
  partsRow(
    'Score',
    [
      { text: `${score.total} / 100`, paint: bold },
      { text: `Grade ${score.grade}`, paint: (t) => bold(gradePaint(score.grade, c)(t)) },
    ],
  );
  row('Verified', dateOnly(result.checkedAt));
  urlRow('Badge', result.badges.svg);
  urlRow('Compare', result.badges.page);
  rule();

  // ---- Breakdown, caps, notices ------------------------------------------
  const components = score.components;
  row(
    'Breakdown',
    `Impact ${num(components.impact, 1)}/60 · Cost ${num(components.cost, 1)}/25 · Risk ${num(components.risk, 1)}/15`,
  );

  if (score.caps.length > 0) {
    row('Capped', score.caps.map((cap) => `${cap.code} (max ${cap.limit})`).join(' · '), c.yellow);
    bullets(
      score.caps.map((cap) => `${cap.code}: ${cap.reason}`),
      c.yellow,
    );
  }

  if (result.engine.simulated) {
    // Kept on one line on purpose: the caveat must be impossible to miss.
    out.push(INDENT + bold(c.yellow('Simulated run (scripted adapter). This is not a measurement of your skill.')));
  }

  if (score.fixes.length > 0) {
    out.push('');
    out.push(`${INDENT}${bold('What to fix')}`);
    bullets(score.fixes);
  }

  // ---- Optional raw detail ------------------------------------------------
  if (options.showRaw) {
    if (score.strengths.length > 0) {
      rule();
      out.push(`${INDENT}${bold('Strengths')}`);
      bullets(score.strengths, c.green);
    }
    if (result.tasks.length > 0) {
      rule();
      out.push(`${INDENT}${bold('Tasks')}`);
      bullets(
        result.tasks.map((task) => {
          const b = `${task.baseline.successes}/${task.baseline.runs} (${num(task.baseline.successRate * 100, 1)}%)`;
          const s = `${task.skill.successes}/${task.skill.runs} (${num(task.skill.successRate * 100, 1)}%)`;
          return `${task.id}: without ${b} -> with ${s}  ${signed(task.deltaPp, 1)} pp`;
        }),
      );
    }
    rule();
    row('Raw', `${result.runs.length} runs · ${result.impact.runsPerSide} per side · score model ${score.modelVersion}`);
  }

  rule();
  return out.join('\n') + '\n';
}
