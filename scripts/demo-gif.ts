/**
 * Skillproof — 30-second demo GIF generator.
 *
 *   npx tsx scripts/demo-gif.ts [--result <file>] [--out docs/assets/demo.gif] [--png <frameIndex:path>]
 *
 * Renders real CLI output (formatScorecard in color) into an animated terminal
 * GIF using only Node built-ins: a 5x7 bitmap font, an ANSI SGR parser, a
 * GIF89a LZW encoder and a small PNG writer for inspecting frames.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import type { Grade, ResultDocument, RiskLevel } from '../src/core/types.js';
import { dateOnly } from '../src/core/util.js';
import { badgeMarkdown } from '../src/report/paths.js';
import { formatScorecard } from '../src/report/scorecard.js';
import { gradeColor } from '../src/score/score.js';

/* ================================================================== */
/* 1. Palette                                                         */
/* ================================================================== */

const PALETTE: ReadonlyArray<readonly [number, number, number]> = [
  [0x0b, 0x0f, 0x14], // 0  night background
  [0x12, 0x18, 0x21], // 1  title bar
  [0xec, 0xe7, 0xda], // 2  text
  [0x93, 0xa0, 0xae], // 3  muted
  [0x2b, 0xd6, 0x8f], // 4  signal (proof green)
  [0xd9, 0x9a, 0x2b], // 5  amber
  [0xf0, 0x64, 0x5a], // 6  red
  [0xff, 0xff, 0xff], // 7  white (bold)
  [0x23, 0x2c, 0x38], // 8  rule / dots
  [0x5b, 0x8d, 0xef], // 9  blue
  [0x0b, 0x8f, 0x5a], // 10 badge green (A)
  [0xb4, 0x53, 0x09], // 11 badge amber (C / demo)
  [0x1f, 0x5f, 0xbf], // 12 badge blue (B)
  [0xc2, 0x41, 0x0c], // 13 badge orange (D)
  [0xc0, 0x39, 0x2b], // 14 badge red (F)
  [0xf4, 0xf1, 0xe8], // 15 paper (badge card)
];

/* ================================================================== */
/* 2. 5x7 bitmap font                                                 */
/* ================================================================== */

const GLYPHS: Record<string, readonly string[]> = {
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '"': ['.#.#.', '.#.#.', '.....', '.....', '.....', '.....', '.....'],
  '#': ['.#.#.', '.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.#.#.'],
  $: ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..'],
  '%': ['##..#', '##..#', '...#.', '..#..', '.#...', '#..##', '#..##'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
  "'": ['..#..', '..#..', '.....', '.....', '.....', '.....', '.....'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  '*': ['.....', '..#..', '#.#.#', '.###.', '#.#.#', '..#..', '.....'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  ',': ['.....', '.....', '.....', '.....', '..##.', '..#..', '.#...'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  '/': ['....#', '...#.', '...#.', '..#..', '.#...', '.#...', '#....'],
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['#####', '...#.', '..#..', '...#.', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  ';': ['.....', '.##..', '.##..', '.....', '.##..', '..#..', '.#...'],
  '<': ['...#.', '..#..', '.#...', '#....', '.#...', '..#..', '...#.'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
  '>': ['.#...', '..#..', '...#.', '....#', '...#.', '..#..', '.#...'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '@': ['.###.', '#...#', '....#', '.##.#', '#.#.#', '#.#.#', '.####'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['###..', '#..#.', '#...#', '#...#', '#...#', '#..#.', '###..'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '[': ['.###.', '.#...', '.#...', '.#...', '.#...', '.#...', '.###.'],
  '\\': ['#....', '.#...', '.#...', '..#..', '...#.', '...#.', '....#'],
  ']': ['.###.', '...#.', '...#.', '...#.', '...#.', '...#.', '.###.'],
  '^': ['..#..', '.#.#.', '#...#', '.....', '.....', '.....', '.....'],
  _: ['.....', '.....', '.....', '.....', '.....', '.....', '#####'],
  '`': ['.#...', '..#..', '.....', '.....', '.....', '.....', '.....'],
  a: ['.....', '.....', '.###.', '....#', '.####', '#...#', '.####'],
  b: ['#....', '#....', '####.', '#...#', '#...#', '#...#', '####.'],
  c: ['.....', '.....', '.###.', '#....', '#....', '#...#', '.###.'],
  d: ['....#', '....#', '.####', '#...#', '#...#', '#...#', '.####'],
  e: ['.....', '.....', '.###.', '#...#', '#####', '#....', '.###.'],
  f: ['..##.', '.#..#', '.#...', '###..', '.#...', '.#...', '.#...'],
  g: ['.....', '.####', '#...#', '#...#', '.####', '....#', '.###.'],
  h: ['#....', '#....', '####.', '#...#', '#...#', '#...#', '#...#'],
  i: ['..#..', '.....', '.##..', '..#..', '..#..', '..#..', '.###.'],
  j: ['...#.', '.....', '..##.', '...#.', '...#.', '#..#.', '.##..'],
  k: ['#....', '#....', '#..#.', '#.#..', '##...', '#.#..', '#..#.'],
  l: ['.##..', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  m: ['.....', '.....', '##.#.', '#.#.#', '#.#.#', '#.#.#', '#.#.#'],
  n: ['.....', '.....', '####.', '#...#', '#...#', '#...#', '#...#'],
  o: ['.....', '.....', '.###.', '#...#', '#...#', '#...#', '.###.'],
  p: ['.....', '####.', '#...#', '#...#', '####.', '#....', '#....'],
  q: ['.....', '.####', '#...#', '#...#', '.####', '....#', '....#'],
  r: ['.....', '.....', '#.##.', '##..#', '#....', '#....', '#....'],
  s: ['.....', '.....', '.####', '#....', '.###.', '....#', '####.'],
  t: ['.#...', '.#...', '###..', '.#...', '.#...', '.#..#', '..##.'],
  u: ['.....', '.....', '#...#', '#...#', '#...#', '#..##', '.##.#'],
  v: ['.....', '.....', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  w: ['.....', '.....', '#...#', '#...#', '#.#.#', '#.#.#', '.#.#.'],
  x: ['.....', '.....', '#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
  y: ['.....', '#...#', '#...#', '#...#', '.####', '....#', '.###.'],
  z: ['.....', '.....', '#####', '...#.', '..#..', '.#...', '#####'],
  '{': ['...#.', '..#..', '..#..', '.#...', '..#..', '..#..', '...#.'],
  '|': ['..#..', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  '}': ['.#...', '..#..', '..#..', '...#.', '..#..', '..#..', '.#...'],
  '~': ['.....', '.....', '.#...', '#.#.#', '...#.', '.....', '.....'],
  // Extra glyphs used by Skillproof output and frames.
  '─': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '—': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '·': ['.....', '.....', '.....', '..#..', '.....', '.....', '.....'],
  '…': ['.....', '.....', '.....', '.....', '.....', '.....', '#.#.#'],
  '→': ['.....', '..#..', '...#.', '#####', '...#.', '..#..', '.....'],
  '×': ['.....', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '.....'],
  '✓': ['.....', '....#', '...#.', '#.#..', '.#...', '.....', '.....'],
  '•': ['.....', '.....', '.###.', '.###.', '.###.', '.....', '.....'],
};

/* ================================================================== */
/* 3. Canvas                                                          */
/* ================================================================== */

const W = 1040;
const H = 640;
const TITLE_H = 46;
const X0 = 28;
const Y0 = 66;
const SCALE = 2;
const CW = 6 * SCALE; // 12px per character cell
const ROW_H = 18; // 14px glyph + 4px leading
const COLS = Math.floor((W - X0 * 2) / CW); // 82
const CONTENT_COLS = 80;

class Canvas {
  readonly w = W;
  readonly h = H;
  readonly px = new Uint8Array(W * H);

  fill(color: number): void {
    this.px.fill(color);
  }

  rect(x: number, y: number, w: number, h: number, color: number): void {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.w, Math.round(x + w));
    const y1 = Math.min(this.h, Math.round(y + h));
    for (let yy = y0; yy < y1; yy++) {
      const row = yy * this.w;
      for (let xx = x0; xx < x1; xx++) this.px[row + xx] = color;
    }
  }

  circle(cx: number, cy: number, r: number, color: number): void {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r * r) {
          const x = Math.round(cx + dx);
          const y = Math.round(cy + dy);
          if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = color;
        }
      }
    }
  }
}

/* ================================================================== */
/* 4. Text, ANSI and wrapping                                         */
/* ================================================================== */

interface Run {
  ch: string;
  fg: number;
  bold?: boolean;
  underline?: boolean;
}

function textRuns(text: string, fg: number, opts: { bold?: boolean; underline?: boolean } = {}): Run[] {
  const runs: Run[] = [];
  for (const ch of text) runs.push({ ch, fg, bold: opts.bold, underline: opts.underline });
  return runs;
}

/** Parses the SGR codes that picocolors emits into colored runs. */
function parseAnsi(line: string, baseFg = 2): Run[] {
  const runs: Run[] = [];
  let fg = baseFg;
  let bold = false;
  let underline = false;
  let i = 0;
  while (i < line.length) {
    const ch = line[i]!;
    if (ch === '\u001b') {
      const m = /^\u001b\[([0-9;]*)m/.exec(line.slice(i));
      if (m) {
        const codes = m[1] === '' ? [0] : m[1]!.split(';').map(Number);
        for (const c of codes) {
          if (c === 0) {
            fg = baseFg;
            bold = false;
            underline = false;
          } else if (c === 1) bold = true;
          else if (c === 2) fg = 3;
          else if (c === 4) underline = true;
          else if (c === 22) bold = false;
          else if (c === 24) underline = false;
          else if (c === 39) fg = baseFg;
          else if (c === 31) fg = 6;
          else if (c === 32) fg = 4;
          else if (c === 33) fg = 5;
          else if (c === 34) fg = 9;
          else if (c === 35) fg = 5;
          else if (c === 36) fg = 9;
          else if (c === 37) fg = 7;
          else if (c === 90) fg = 3;
          else if (c === 97) fg = 7;
        }
        i += m[0].length;
        continue;
      }
    }
    runs.push({ ch, fg, bold, underline });
    i++;
  }
  return runs;
}

function chunkRuns(runs: Run[], width: number): Run[][] {
  if (runs.length === 0) return [[]];
  const out: Run[][] = [];
  for (let i = 0; i < runs.length; i += width) out.push(runs.slice(i, i + width));
  return out;
}

/** Word-wrap plain text; long words are hard-split; indents count toward the width. */
function wrapPlain(text: string, width: number, firstIndent = '', restIndent = ''): string[] {
  if (text.trim() === '') return [''];
  const usable = Math.max(8, width - restIndent.length);
  const words: string[] = [];
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (w.length <= usable) words.push(w);
    else for (let i = 0; i < w.length; i += usable) words.push(w.slice(i, i + usable));
  }
  const out: string[] = [];
  let line = firstIndent;
  let first = true;
  for (const w of words) {
    const base = first ? firstIndent : restIndent;
    const candidate = line === base ? base + w : `${line} ${w}`;
    if (candidate.length <= width) {
      line = candidate;
    } else {
      if (line !== '') out.push(line);
      first = false;
      line = restIndent + w;
    }
  }
  if (line !== '' || out.length === 0) out.push(line);
  return out;
}

/* ================================================================== */
/* 5. Drawing                                                         */
/* ================================================================== */

function drawGlyph(cv: Canvas, x: number, y: number, ch: string, fg: number, scale: number): void {
  const adv = 6 * scale;
  if (ch === '─' || ch === '—') {
    cv.rect(x, y + 3 * scale, adv, scale, fg);
    return;
  }
  if (ch === '·') {
    cv.rect(x + 2 * scale, y + 3 * scale, 2 * scale, 2 * scale, fg);
    return;
  }
  if (ch === ' ') return;
  const g = GLYPHS[ch] ?? GLYPHS['?']!;
  for (let row = 0; row < 7; row++) {
    const bits = g[row]!;
    for (let col = 0; col < 5; col++) {
      if (bits[col] === '#') cv.rect(x + col * scale, y + row * scale, scale, scale, fg);
    }
  }
}

function inkOf(run: Run): number {
  if (run.bold && (run.fg === 2 || run.fg === 3)) return 7;
  return run.fg;
}

/** Draws one line of runs. Returns the x coordinate after the last cell. */
function drawRuns(cv: Canvas, x: number, y: number, runs: Run[], scale: number = SCALE): number {
  let cx = x;
  const adv = 6 * scale;
  for (const run of runs) {
    const fg = inkOf(run);
    drawGlyph(cv, cx, y, run.ch, fg, scale);
    if (run.underline) cv.rect(cx, y + 7 * scale + 1, adv, Math.max(1, scale - 1), fg);
    cx += adv;
  }
  return cx;
}

/** Draws runs wrapped to `cols` columns. Returns the y after the last row. */
function drawRunsBlock(
  cv: Canvas,
  runs: Run[],
  x: number,
  y: number,
  cols: number = CONTENT_COLS,
  scale: number = SCALE,
  rowH: number = ROW_H,
): number {
  const glyphH = 7 * scale;
  const oy = Math.max(0, Math.round((rowH - glyphH) / 2));
  let cy = y;
  for (const chunk of chunkRuns(runs, cols)) {
    drawRuns(cv, x, cy + oy, chunk, scale);
    cy += rowH;
  }
  return cy;
}

function levelInk(level: RiskLevel): number {
  if (level === 'LOW') return 4;
  if (level === 'MEDIUM') return 5;
  return 6;
}

const GRADE_INK: Record<string, number> = {
  '#0B8F5A': 10,
  '#1F5FBF': 12,
  '#B45309': 11,
  '#C2410C': 13,
  '#C0392B': 14,
};

function gradeInk(grade: Grade): number {
  return GRADE_INK[gradeColor(grade).toUpperCase()] ?? 10;
}

/** Dark terminal window with title bar. */
function newTerminal(): Canvas {
  const cv = new Canvas();
  cv.fill(0);
  cv.rect(0, 0, W, TITLE_H, 1);
  cv.rect(0, TITLE_H - 1, W, 1, 8);
  for (const dx of [26, 46, 66]) cv.circle(dx, TITLE_H / 2, 5, 8);
  const title = textRuns('zsh — skillproof', 3);
  drawRuns(cv, Math.round((W - title.length * CW) / 2), 16, title);
  return cv;
}

function promptRuns(command: string): Run[] {
  return [{ ch: '$', fg: 4, bold: true }, { ch: ' ', fg: 2 }, ...textRuns(command, 7)];
}

function urlLine(label: string, url: string): Run[] {
  return [...textRuns(label.padEnd(9), 3), ...textRuns(url, 2, { underline: true })];
}

/** Draws the README badge on a paper card. Returns the card height. */
function drawBadgePill(cv: Canvas, x: number, y: number, result: ResultDocument): number {
  const date = dateOnly(result.checkedAt);
  const segments: Array<{ text: string; bg: number }> = [{ text: 'skillproof', bg: 0 }];
  if (result.engine.simulated) segments.push({ text: 'demo', bg: 11 });
  segments.push({ text: `${result.score.grade} · ${date}`, bg: gradeInk(result.score.grade) });

  const scale = 2;
  const adv = 6 * scale;
  const padX = 14;
  const pillH = 46;
  const widths = segments.map((s) => s.text.length * adv + padX * 2);
  const total = widths.reduce((a, b) => a + b, 0);
  const cardW = total + 40;
  const cardH = pillH + 32;

  // Paper card with clipped corners.
  cv.rect(x, y, cardW, cardH, 15);
  for (const [cx, cy] of [
    [x, y],
    [x + cardW - 3, y],
    [x, y + cardH - 3],
    [x + cardW - 3, y + cardH - 3],
  ] as const) {
    cv.rect(cx, cy, 3, 3, 0);
  }

  let bx = x + 20;
  const by = y + 16;
  segments.forEach((seg, i) => {
    const w = widths[i]!;
    cv.rect(bx, by, w, pillH, seg.bg);
    if (i > 0) cv.rect(bx, by, 2, pillH, 15);
    const tx = bx + Math.round((w - seg.text.length * adv) / 2);
    drawRuns(cv, tx, by + Math.round((pillH - 7 * scale) / 2), textRuns(seg.text, 7, { bold: true }));
    bx += w;
  });
  return cardH;
}

/* ================================================================== */
/* 6. Frames                                                          */
/* ================================================================== */

interface Frame {
  pixels: Uint8Array;
  delayCs: number;
}

function buildFrames(result: ResultDocument): Frame[] {
  const frames: Frame[] = [];
  const add = (cv: Canvas, delayCs: number): void => {
    frames.push({ pixels: new Uint8Array(cv.px), delayCs });
  };

  const id = result.id;
  const command = `npx @tanay-bot/skillproof check ${id}`;
  const runsPerSide = result.engine.runsPerSide;
  const taskCount = result.tasks.length;
  const totalRuns = result.runs.length || runsPerSide * taskCount * 2;
  const adapterLabel = result.engine.adapterLabel;
  const kb = (result.risk.bytesScanned / 1024).toFixed(1);

  // ---- 1-3. Typing the command --------------------------------------
  // Start the typing part-way through the command so the first frame (also the
  // static poster in READMEs and previews) already reads as a real terminal.
  const partials = [
    command.slice(0, Math.max(16, Math.floor(command.length * 0.55))),
    command.slice(0, Math.max(20, command.length - 3)),
  ];
  for (const partial of partials) {
    const cv = newTerminal();
    const endX = drawRuns(cv, X0, Y0, promptRuns(partial));
    cv.rect(endX + 2, Y0, 10, 14, 3);
    add(cv, 40);
  }
  {
    const cv = newTerminal();
    drawRuns(cv, X0, Y0, promptRuns(command));
    add(cv, 85);
  }

  // ---- 4-6. Progress ------------------------------------------------
  const progressLines: Run[][] = [
    textRuns(`→ fetched ${id} · ${result.risk.filesScanned} files · ${kb} KB`, 2),
    [
      { ch: '→', fg: 4 },
      { ch: ' ', fg: 2 },
      ...textRuns('scan: ', 3),
      ...textRuns(result.risk.level, levelInk(result.risk.level), { bold: true }),
      ...textRuns(` risk · ${result.risk.summary}`, 2),
    ],
    textRuns(`→ running ${totalRuns} runs (${runsPerSide} per side × ${taskCount} tasks) with ${adapterLabel}`, 2),
  ];
  const spinners = ['|', '/', '-'];
  const done = [
    Math.max(1, Math.round(totalRuns * 0.14)),
    Math.round(totalRuns * 0.45),
    Math.round(totalRuns * 0.78),
  ];
  for (let k = 0; k < 3; k++) {
    const cv = newTerminal();
    drawRuns(cv, X0, Y0, promptRuns(command));
    let y = Y0 + ROW_H * 2;
    for (const line of progressLines) {
      // Color the leading arrow on every line.
      const styled = line.map((r, idx) => (idx === 0 && r.ch === '→' ? { ...r, fg: 4 } : r));
      y = drawRunsBlock(cv, styled, X0, y, CONTENT_COLS);
    }
    y += ROW_H;
    const wasDone = done[k]!;
    const statusRuns: Run[] = [
      { ch: spinners[k]!, fg: 4, bold: true },
      { ch: ' ', fg: 2 },
      ...textRuns(`run ${wasDone} / ${totalRuns}`, 2),
    ];
    const endX = X0 + CW + drawRuns(cv, X0 + CW, y, statusRuns);
    const barX = endX + 14;
    const barW = 280;
    cv.rect(barX, y + 4, barW, 8, 8);
    cv.rect(barX, y + 4, Math.round((barW * wasDone) / totalRuns), 8, 4);
    const pct = `${Math.round((100 * wasDone) / totalRuns)}%`;
    drawRuns(cv, barX + barW + 14, y, textRuns(pct, 3));
    add(cv, 82);
  }

  // ---- 7. Scorecard (real CLI output, in color) ---------------------
  {
    const lines = formatScorecard(result, { color: true }).split('\n');
    while (lines.length > 0 && lines[lines.length - 1]!.trim() === '') lines.pop();
    const availH = H - Y0 - 22;
    const scale = lines.length * 16 <= availH ? 2 : 1;
    const rowH = scale === 2 ? Math.min(ROW_H, Math.floor(availH / lines.length)) : 10;
    const pxCols = Math.floor((W - X0 * 2) / (6 * scale));
    const cols = Math.min(CONTENT_COLS, pxCols);
    const cv = newTerminal();
    let y = Y0;
    for (const line of lines) {
      y = drawRunsBlock(cv, parseAnsi(line, 2), X0, y, cols, scale, rowH);
    }
    add(cv, 340);
  }

  // ---- 8. Badge in your README --------------------------------------
  {
    const cv = newTerminal();
    let y = Y0 + 8;
    drawRuns(cv, X0, y, textRuns('Put the badge in your README', 7, { bold: true }));
    y += ROW_H + 18;
    const cardH = drawBadgePill(cv, X0, y, result);
    y += cardH + ROW_H + 6;
    // Split the snippet at the outer link so both lines stay readable and whole:
    //   [![Skillproof badge: A-](.../badge.svg)]
    //     (https://.../s/owner/slug)
    const markdown = badgeMarkdown(result);
    const splitAt = markdown.lastIndexOf('](');
    const snippetLines =
      splitAt > 0
        ? [markdown.slice(0, splitAt + 1), `  ${markdown.slice(splitAt + 1)}`]
        : wrapPlain(markdown, CONTENT_COLS - 2, '', '  ');
    for (const line of snippetLines) {
      const chunks = line.length > CONTENT_COLS ? wrapPlain(line, CONTENT_COLS, '', '    ') : [line];
      for (const chunk of chunks) {
        drawRunsBlock(cv, textRuns(chunk, 2), X0, y, CONTENT_COLS);
        y += ROW_H;
      }
    }
    y += ROW_H;
    drawRuns(cv, X0, y, textRuns('One line of markdown. A reproducible command behind it.', 3));
    y += ROW_H + 2;
    drawRuns(cv, X0, y, textRuns('Every grade links to the raw runs.', 3));
    add(cv, 290);
  }

  // ---- 9. Closing ---------------------------------------------------
  {
    const cv = newTerminal();
    let y = Y0 + 6;
    y = drawRunsBlock(cv, promptRuns('npx @tanay-bot/skillproof check owner/skill'), X0, y, CONTENT_COLS);
    y += ROW_H;
    y = drawRunsBlock(cv, urlLine('Badge', result.badges.svg), X0, y, CONTENT_COLS);
    y = drawRunsBlock(cv, urlLine('Compare', result.badges.page), X0, y, CONTENT_COLS);
    y += ROW_H * 2 + 8;
    drawRuns(cv, X0, y, textRuns('A test suite and trust badge for AI agent skills.', 7, { bold: true }));
    y += ROW_H + 10;
    drawRuns(cv, X0, y, textRuns('Measure, do not judge.', 4, { bold: true }));
    y += ROW_H + 8;
    drawRuns(cv, X0, y, textRuns('tanay-bot.github.io/skillproof', 3));
    add(cv, 310);
  }

  return frames;
}

/* ================================================================== */
/* 7. GIF89a encoder                                                  */
/* ================================================================== */

function lzwEncode(indices: Uint8Array, minCodeSize: number): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const bytes: number[] = [];
  const dictionary = new Int32Array(4096 * 256).fill(-1);
  let bitBuffer = 0;
  let bitCount = 0;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  const emit = (code: number): void => {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      bytes.push(bitBuffer & 0xff);
      bitBuffer >>= 8;
      bitCount -= 8;
    }
  };

  emit(clearCode);
  if (indices.length > 0) {
    let prefix = indices[0]!;
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i]!;
      const key = (prefix << 8) | k;
      const existing = dictionary[key]!;
      if (existing !== -1) {
        prefix = existing;
        continue;
      }
      emit(prefix);
      if (nextCode < 4096) {
        if (nextCode >= 1 << codeSize) codeSize++;
        dictionary[key] = nextCode++;
      } else {
        emit(clearCode);
        dictionary.fill(-1);
        nextCode = eoiCode + 1;
        codeSize = minCodeSize + 1;
      }
      prefix = k;
    }
    emit(prefix);
  }
  emit(eoiCode);
  if (bitCount > 0) bytes.push(bitBuffer & 0xff);
  return Uint8Array.from(bytes);
}

function encodeGif(frames: Frame[]): Buffer {
  const parts: Buffer[] = [];
  parts.push(Buffer.from('GIF89a', 'ascii'));

  const lsd = Buffer.alloc(7);
  lsd.writeUInt16LE(W, 0);
  lsd.writeUInt16LE(H, 2);
  lsd[4] = 0xf3; // global color table, 16 entries (size field = 3)
  lsd[5] = 0; // background index = night
  lsd[6] = 0;
  parts.push(lsd);

  const gct = Buffer.alloc(16 * 3);
  for (let i = 0; i < 16; i++) {
    const [r, g, b] = PALETTE[i]!;
    gct[i * 3] = r;
    gct[i * 3 + 1] = g;
    gct[i * 3 + 2] = b;
  }
  parts.push(gct);

  // NETSCAPE2.0 application extension: loop forever.
  parts.push(
    Buffer.from([0x21, 0xff, 0x0b]),
    Buffer.from('NETSCAPE2.0', 'ascii'),
    Buffer.from([0x03, 0x01, 0x00, 0x00, 0x00]),
  );

  for (const frame of frames) {
    // Graphic control extension: disposal = do not dispose, delay in centiseconds.
    const delay = Math.max(2, Math.min(0xffff, Math.round(frame.delayCs)));
    parts.push(Buffer.from([0x21, 0xf9, 0x04, 0x04, delay & 0xff, (delay >> 8) & 0xff, 0x00, 0x00]));

    // Image descriptor: full canvas, no local table, not interlaced.
    const desc = Buffer.alloc(10);
    desc[0] = 0x2c;
    desc.writeUInt16LE(0, 1);
    desc.writeUInt16LE(0, 3);
    desc.writeUInt16LE(W, 5);
    desc.writeUInt16LE(H, 7);
    desc[9] = 0;
    parts.push(desc);

    const minCodeSize = 4;
    parts.push(Buffer.from([minCodeSize]));
    const lzw = lzwEncode(frame.pixels, minCodeSize);
    for (let i = 0; i < lzw.length; i += 255) {
      const chunk = lzw.subarray(i, Math.min(i + 255, lzw.length));
      parts.push(Buffer.from([chunk.length]), Buffer.from(chunk));
    }
    parts.push(Buffer.from([0x00]));
  }

  parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}

/* ================================================================== */
/* 8. PNG writer (for frame inspection)                               */
/* ================================================================== */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(indices: Uint8Array): Buffer {
  const stride = W * 3 + 1;
  const raw = Buffer.alloc(stride * H);
  for (let y = 0; y < H; y++) {
    const base = y * stride;
    raw[base] = 0; // filter: none
    for (let x = 0; x < W; x++) {
      const [r, g, b] = PALETTE[indices[y * W + x]!]!;
      const o = base + 1 + x * 3;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: truecolor
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ================================================================== */
/* 9. CLI                                                             */
/* ================================================================== */

interface Args {
  result: string;
  out: string;
  png: Array<{ index: number; path: string }>;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { result: 'fixtures/sample-result.json', out: 'docs/assets/demo.gif', png: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--result' || a === '--out') {
      const v = argv[++i];
      if (!v) throw new Error(`Missing value for ${a}`);
      if (a === '--result') args.result = v;
      else args.out = v;
    } else if (a === '--png') {
      const v = argv[++i];
      if (!v) throw new Error('Missing value for --png (expected <frameIndex:path>)');
      const colon = v.indexOf(':');
      const index = Number(colon >= 0 ? v.slice(0, colon) : v);
      const path = colon >= 0 ? v.slice(colon + 1) : '';
      if (!Number.isInteger(index) || index < 0 || !path) {
        throw new Error('Bad --png value. Use --png <frameIndex:path>, for example --png 3:.tmp/frame.png');
      }
      args.png.push({ index, path });
    } else if (a === '--help' || a === '-h') {
      console.log(
        [
          'Usage: npx tsx scripts/demo-gif.ts [options]',
          '  --result <file>            Result JSON (default fixtures/sample-result.json)',
          '  --out <file>               GIF output (default docs/assets/demo.gif)',
          '  --png <frameIndex:path>    Also write a frame as PNG (repeatable)',
        ].join('\n'),
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return args;
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const result = JSON.parse(readFileSync(resolve(args.result), 'utf8')) as ResultDocument;
  const frames = buildFrames(result);
  const gifPath = resolve(args.out);
  mkdirSync(dirname(gifPath), { recursive: true });
  const gif = encodeGif(frames);
  writeFileSync(gifPath, gif);

  for (const dump of args.png) {
    const frame = frames[dump.index];
    if (!frame) throw new Error(`Frame ${dump.index} does not exist (frames: 0..${frames.length - 1})`);
    const pngPath = resolve(dump.path);
    mkdirSync(dirname(pngPath), { recursive: true });
    writeFileSync(pngPath, encodePng(frame.pixels));
    console.log(`wrote ${dump.path} (frame ${dump.index})`);
  }

  const totalSec = frames.reduce((sum, f) => sum + f.delayCs, 0) / 100;
  console.log(
    `wrote ${args.out} · ${frames.length} frames · ${W}x${H} · ${(gif.length / 1024).toFixed(1)} KB · ${totalSec.toFixed(1)}s loop`,
  );
  console.log(`frames: ${frames.map((f, i) => `${i}:${(f.delayCs / 100).toFixed(2)}s`).join(' ')}`);
}

main();
