/**
 * A small, safe Markdown renderer for the docs pages.
 *
 * Everything is escaped by default: raw HTML in Markdown is shown as text.
 * Supported: frontmatter (YAML), headings (with ids + TOC), paragraphs, bold,
 * italic, strikethrough, inline code, links, images, autolinks, fenced code
 * blocks with a tiny highlighter (bash, ts/js, json, yaml), ordered and
 * unordered lists (one nested level), tables, blockquotes, callouts,
 * horizontal rules.
 */
import { parse as parseYaml } from 'yaml';
import { escapeHtml, slugify, truncate } from '../../src/core/util.js';

export interface DocFrontmatter {
  title?: string;
  description?: string;
  section?: string;
  order?: number | string;
  [key: string]: unknown;
}

export interface ParsedFrontmatter {
  frontmatter: DocFrontmatter;
  body: string;
  hasFrontmatter: boolean;
}

/** Splits `---` YAML frontmatter from the body. Never throws on bad YAML. */
export function parseFrontmatter(raw: string): ParsedFrontmatter {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!text.startsWith('---\n') && text.trimStart() !== '---') {
    return { frontmatter: {}, body: text, hasFrontmatter: false };
  }
  const lines = text.split('\n');
  // Allow leading blank lines before the opening fence.
  let start = 0;
  while (start < lines.length && lines[start].trim() === '') start++;
  if (lines[start]?.trim() !== '---') return { frontmatter: {}, body: text, hasFrontmatter: false };
  let end = -1;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      end = i;
      break;
    }
  }
  if (end === -1) return { frontmatter: {}, body: text, hasFrontmatter: false };
  const yamlText = lines.slice(start + 1, end).join('\n');
  let data: unknown = {};
  try {
    data = parseYaml(yamlText) ?? {};
  } catch {
    data = {};
  }
  const frontmatter = (data && typeof data === 'object' && !Array.isArray(data) ? data : {}) as DocFrontmatter;
  const body = lines.slice(end + 1).join('\n');
  return { frontmatter, body, hasFrontmatter: true };
}

export interface TocEntry {
  id: string;
  text: string;
  level: number;
}

export interface MarkdownResult {
  html: string;
  toc: TocEntry[];
}

export interface MarkdownOptions {
  /** Rewrites hrefs (docs links, GitHub links). */
  rewriteHref?: (href: string) => string;
  /** Drop the first `# H1` because the page template prints the title. */
  skipFirstH1?: boolean;
  headingOffset?: number;
}

/* ------------------------------------------------------------------ */
/* Inline rendering                                                    */
/* ------------------------------------------------------------------ */

function isAlnum(ch: string | undefined): boolean {
  return !!ch && /[A-Za-z0-9]/.test(ch);
}

function isSpace(ch: string | undefined): boolean {
  return !ch || /\s/.test(ch);
}

interface InlineContext {
  rewriteHref: (href: string) => string;
}

/** Strips inline markdown to plain text (for heading ids and TOC labels). */
export function inlineToText(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) {
      out += text[i + 1];
      i += 2;
      continue;
    }
    if (ch === '`') {
      let run = 1;
      while (text[i + run] === '`') run++;
      const fence = '`'.repeat(run);
      const close = text.indexOf(fence, i + run);
      if (close !== -1) {
        out += text.slice(i + run, close).replace(/^ (.*) $/, '$1');
        i = close + run;
        continue;
      }
    }
    if (ch === '!' && text[i + 1] === '[') {
      const link = parseLinkAt(text, i + 1);
      if (link) {
        out += inlineToText(link.label);
        i = link.end;
        continue;
      }
    }
    if (ch === '[') {
      const link = parseLinkAt(text, i);
      if (link) {
        out += inlineToText(link.label);
        i = link.end;
        continue;
      }
    }
    if (ch === '*' || ch === '_' || ch === '~') {
      const next = text[i + 1];
      if (next === ch) {
        // double delimiter: skip both, content is processed normally
        const close = text.indexOf(ch + ch, i + 2);
        if (close !== -1) {
          out += inlineToText(text.slice(i + 2, close));
          i = close + 2;
          continue;
        }
      } else if (ch !== '~' && !isSpace(next)) {
        const close = findEmphasisClose(text, i + 1, ch);
        if (close !== -1) {
          out += inlineToText(text.slice(i + 1, close));
          i = close + 1;
          continue;
        }
      }
    }
    out += ch;
    i++;
  }
  return out;
}

function findEmphasisClose(text: string, from: number, delim: string): number {
  let i = from;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '`') {
      let run = 1;
      while (text[i + run] === '`') run++;
      const close = text.indexOf('`'.repeat(run), i + run);
      if (close !== -1) {
        i = close + run;
        continue;
      }
    }
    if (ch === delim && !isSpace(text[i - 1]) && (delim !== '_' || !isAlnum(text[i + 1]))) {
      if (text[i + 1] === delim) {
        i += 2;
        continue;
      }
      return i;
    }
    i++;
  }
  return -1;
}

interface LinkMatch {
  label: string;
  href: string;
  title: string | null;
  end: number;
}

/** Parses `[label](href "title")` starting at the `[`. */
function parseLinkAt(text: string, open: number): LinkMatch | null {
  if (text[open] !== '[') return null;
  let depth = 0;
  let close = -1;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '`') {
      const tickEnd = text.indexOf('`', i + 1);
      if (tickEnd !== -1) {
        i = tickEnd;
        continue;
      }
    }
    if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) {
        close = i;
        break;
      }
    }
  }
  if (close === -1 || text[close + 1] !== '(') return null;
  let i = close + 2;
  while (text[i] === ' ') i++;
  let href = '';
  if (text[i] === '<') {
    const endAngle = text.indexOf('>', i + 1);
    if (endAngle === -1) return null;
    href = text.slice(i + 1, endAngle);
    i = endAngle + 1;
  } else {
    let paren = 0;
    const start = i;
    while (i < text.length) {
      const ch = text[i];
      if (ch === '\\' && i + 1 < text.length) {
        i += 2;
        continue;
      }
      if (ch === '(') paren++;
      else if (ch === ')') {
        if (paren === 0) break;
        paren--;
      } else if (/\s/.test(ch)) break;
      i++;
    }
    href = text.slice(start, i);
  }
  while (text[i] === ' ') i++;
  let title: string | null = null;
  if (text[i] === '"' || text[i] === "'") {
    const quote = text[i];
    const endQuote = text.indexOf(quote, i + 1);
    if (endQuote === -1) return null;
    title = text.slice(i + 1, endQuote);
    i = endQuote + 1;
    while (text[i] === ' ') i++;
  }
  if (text[i] !== ')') return null;
  return { label: text.slice(open + 1, close), href: href.replace(/\\([\\()])/g, '$1'), title, end: i + 1 };
}

function renderInline(text: string, ctx: InlineContext): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    // Backslash escape
    if (ch === '\\' && i + 1 < text.length && /[\\`*_{}[\]()#+\-.!~|>]/.test(text[i + 1])) {
      out += escapeHtml(text[i + 1]);
      i += 2;
      continue;
    }
    // Code span
    if (ch === '`') {
      let run = 1;
      while (text[i + run] === '`') run++;
      const fence = '`'.repeat(run);
      const close = text.indexOf(fence, i + run);
      if (close !== -1) {
        let code = text.slice(i + run, close);
        if (code.length > 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim() !== '') {
          code = code.slice(1, -1);
        }
        out += `<code>${escapeHtml(code)}</code>`;
        i = close + run;
        continue;
      }
      out += escapeHtml(fence);
      i += run;
      continue;
    }
    // Image
    if (ch === '!' && text[i + 1] === '[') {
      const link = parseLinkAt(text, i + 1);
      if (link) {
        const src = ctx.rewriteHref(link.href);
        const title = link.title ? ` title="${escapeHtml(link.title)}"` : '';
        out += `<img src="${escapeHtml(src)}" alt="${escapeHtml(inlineToText(link.label))}"${title} loading="lazy">`;
        i = link.end;
        continue;
      }
    }
    // Link
    if (ch === '[') {
      const link = parseLinkAt(text, i);
      if (link) {
        const href = ctx.rewriteHref(link.href);
        const title = link.title ? ` title="${escapeHtml(link.title)}"` : '';
        out += `<a href="${escapeHtml(href)}"${title}>${renderInline(link.label, ctx)}</a>`;
        i = link.end;
        continue;
      }
    }
    // Autolink
    if (ch === '<') {
      const m = /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/.exec(text.slice(i));
      if (m) {
        const href = m[1];
        out += `<a href="${escapeHtml(href)}">${escapeHtml(href.replace(/^mailto:/, ''))}</a>`;
        i += m[0].length;
        continue;
      }
    }
    // Strong / emphasis / strikethrough
    if (ch === '*') {
      if (text[i + 1] === '*') {
        const close = text.indexOf('**', i + 2);
        if (close !== -1 && close > i + 2) {
          out += `<strong>${renderInline(text.slice(i + 2, close), ctx)}</strong>`;
          i = close + 2;
          continue;
        }
      } else if (!isSpace(text[i + 1])) {
        const close = findEmphasisClose(text, i + 1, '*');
        if (close !== -1) {
          out += `<em>${renderInline(text.slice(i + 1, close), ctx)}</em>`;
          i = close + 1;
          continue;
        }
      }
    }
    if (ch === '_') {
      const prev = i === 0 ? undefined : text[i - 1];
      if (!isAlnum(prev)) {
        if (text[i + 1] === '_') {
          const close = text.indexOf('__', i + 2);
          if (close !== -1 && close > i + 2 && !isAlnum(text[close + 2])) {
            out += `<strong>${renderInline(text.slice(i + 2, close), ctx)}</strong>`;
            i = close + 2;
            continue;
          }
        } else if (!isSpace(text[i + 1])) {
          const close = findEmphasisClose(text, i + 1, '_');
          if (close !== -1) {
            out += `<em>${renderInline(text.slice(i + 1, close), ctx)}</em>`;
            i = close + 1;
            continue;
          }
        }
      }
    }
    if (ch === '~' && text[i + 1] === '~') {
      const close = text.indexOf('~~', i + 2);
      if (close !== -1 && close > i + 2) {
        out += `<del>${renderInline(text.slice(i + 2, close), ctx)}</del>`;
        i = close + 2;
        continue;
      }
    }
    if (ch === '\n') {
      out += ' ';
      i++;
      continue;
    }
    out += escapeHtml(ch);
    i++;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Code highlighting                                                   */
/* ------------------------------------------------------------------ */

type TokenRule = { cls: string; re: RegExp };

interface LangSpec {
  label: string;
  rules: TokenRule[];
  /** Characters that must precede `#` comments (bash/yaml). */
  hashComment: boolean;
}

const BASH: LangSpec = {
  label: 'bash',
  hashComment: true,
  rules: [
    { cls: 'tok-str', re: /^"(?:[^"\\]|\\.)*"/ },
    { cls: 'tok-str', re: /^'[^']*'/ },
    { cls: 'tok-var', re: /^\$\{[^}\n]+\}|^\$[A-Za-z_][A-Za-z0-9_]*|^\$[0-9@#?*!-]/ },
    { cls: 'tok-flag', re: /^(?<=\s)--?[A-Za-z][\w-]*/ },
    {
      cls: 'tok-kw',
      re: /^(?:npx|npm|node|git|bash|sh|curl|wget|cd|echo|printf|export|mkdir|rm|cp|mv|chmod|chown|cat|grep|sed|awk|python3?|touch|ls|pwd|env|set|source|test|true|false|if|then|else|fi|for|do|done|while|in|function|return|exit|sudo|docker|make|jq)\b/,
    },
    { cls: 'tok-num', re: /^\d[\d.]*/ },
    { cls: 'tok-op', re: /^(?:\|\||&&|[|;&><=])/ },
  ],
};

const TS: LangSpec = {
  label: 'ts',
  hashComment: false,
  rules: [
    { cls: 'tok-comment', re: /^\/\/[^\n]*/ },
    { cls: 'tok-comment', re: /^\/\*[\s\S]*?\*\// },
    { cls: 'tok-str', re: /^"(?:[^"\\\n]|\\.)*"/ },
    { cls: 'tok-str', re: /^'(?:[^'\\\n]|\\.)*'/ },
    { cls: 'tok-str', re: /^`(?:[^`\\]|\\.)*`/ },
    {
      cls: 'tok-kw',
      re: /^(?:import|export|from|const|let|var|function|return|if|else|for|of|in|while|new|async|await|type|interface|class|extends|implements|throw|try|catch|finally|true|false|null|undefined|void|as|readonly|switch|case|break|default|typeof|instanceof|this|yield|static|public|private|enum)\b/,
    },
    { cls: 'tok-num', re: /^\d[\d_]*(?:\.\d+)?/ },
    { cls: 'tok-fn', re: /^[A-Za-z_$][\w$]*(?=\s*\()/ },
    { cls: 'tok-op', re: /^(?:=>|===|!==|==|!=|<=|>=|\?\?|\?\.|&&|\|\||[+\-*/%=<>!&|?:])/ },
  ],
};

const JSON_SPEC: LangSpec = {
  label: 'json',
  hashComment: false,
  rules: [
    { cls: 'tok-key', re: /^"(?:[^"\\]|\\.)*"(?=\s*:)/ },
    { cls: 'tok-str', re: /^"(?:[^"\\]|\\.)*"/ },
    { cls: 'tok-num', re: /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/ },
    { cls: 'tok-kw', re: /^(?:true|false|null)\b/ },
  ],
};

const YAML_SPEC: LangSpec = {
  label: 'yaml',
  hashComment: true,
  rules: [
    { cls: 'tok-key', re: /^[A-Za-z_][\w.-]*(?=\s*:)/ },
    { cls: 'tok-str', re: /^"(?:[^"\\]|\\.)*"/ },
    { cls: 'tok-str', re: /^'[^']*'/ },
    { cls: 'tok-num', re: /^-?\d+(?:\.\d+)?/ },
    { cls: 'tok-kw', re: /^(?:true|false|null|yes|no)\b/ },
    { cls: 'tok-op', re: /^[-:\[\]{}|>]/ },
  ],
};

const LANG_ALIASES: Record<string, LangSpec> = {
  bash: BASH,
  sh: BASH,
  shell: BASH,
  zsh: BASH,
  console: BASH,
  ts: TS,
  typescript: TS,
  js: TS,
  javascript: TS,
  mjs: TS,
  json: JSON_SPEC,
  jsonc: JSON_SPEC,
  yaml: YAML_SPEC,
  yml: YAML_SPEC,
};

export function highlightCode(code: string, lang: string): string {
  const key = lang.trim().toLowerCase();
  const spec = LANG_ALIASES[key];
  if (!spec) return escapeHtml(code);
  let out = '';
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    // hash comments (bash / yaml): only at start of line or after whitespace
    if (spec.hashComment && ch === '#' && (i === 0 || code[i - 1] === '\n' || /\s/.test(code[i - 1]))) {
      const nl = code.indexOf('\n', i);
      const end = nl === -1 ? code.length : nl;
      out += `<span class="tok-comment">${escapeHtml(code.slice(i, end))}</span>`;
      i = end;
      continue;
    }
    let matched = false;
    for (const rule of spec.rules) {
      // Sticky rules using lookbehind need the original position, so slice once.
      const m = rule.re.exec(code.slice(i, Math.min(code.length, i + 400)));
      if (m && m[0].length > 0) {
        out += `<span class="${rule.cls}">${escapeHtml(m[0])}</span>`;
        i += m[0].length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      out += escapeHtml(ch);
      i++;
    }
  }
  return out;
}

function renderCodeBlock(code: string, lang: string): string {
  const label = lang.trim() || 'text';
  const html = highlightCode(code, lang);
  return [
    `<div class="codeblock">`,
    `  <div class="codeblock-bar"><span class="codeblock-lang">${escapeHtml(label)}</span><button class="copy-btn codeblock-copy" type="button" data-copy="${escapeHtml(code)}" aria-label="Copy code block">Copy</button></div>`,
    `  <pre><code>${html}</code></pre>`,
    `</div>`,
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* Block rendering                                                     */
/* ------------------------------------------------------------------ */

interface BlockContext extends InlineContext {
  toc: TocEntry[];
  usedIds: Map<string, number>;
  skipFirstH1: boolean;
  skippedH1: boolean;
  headingOffset: number;
}

function headingId(ctx: BlockContext, text: string): string {
  const base = slugify(inlineToText(text)).replace(/^-+|-+$/g, '') || 'section';
  const count = ctx.usedIds.get(base) ?? 0;
  ctx.usedIds.set(base, count + 1);
  return count === 0 ? base : `${base}-${count + 1}`;
}

function isTableSeparator(line: string): boolean {
  const t = line.trim();
  if (!t.includes('-')) return false;
  const cells = splitTableRow(t);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));
}

function splitTableRow(line: string): string[] {
  let t = line.trim();
  // strip leading/trailing pipes, but keep escaped pipes and inline-code pipes
  const cells: string[] = [];
  let cur = '';
  let inCode = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '\\' && t[i + 1] === '|') {
      cur += '|';
      i++;
      continue;
    }
    if (ch === '`') inCode = !inCode;
    if (ch === '|' && !inCode) {
      cells.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur);
  // Leading and trailing empty cells come from outer pipes.
  if (t.startsWith('|')) cells.shift();
  if (t.endsWith('|') && cells.length > 0) cells.pop();
  return cells.map((c) => c.trim());
}

const CALLOUT_LABELS: Record<string, { cls: string; label: string }> = {
  NOTE: { cls: 'note', label: 'Note' },
  TIP: { cls: 'note', label: 'Tip' },
  IMPORTANT: { cls: 'note', label: 'Important' },
  WARNING: { cls: 'warning', label: 'Warning' },
  CAUTION: { cls: 'warning', label: 'Caution' },
};

function startsBlock(lines: string[], i: number): boolean {
  const line = lines[i] ?? '';
  if (line.trim() === '') return true;
  if (/^ {0,3}(#{1,6})\s+/.test(line)) return true;
  if (/^ {0,3}(```|~~~)/.test(line)) return true;
  if (/^ {0,3}>\s?/.test(line)) return true;
  if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) return true;
  if (/^ {0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) return true;
  if (/^ {0,3}<!--/.test(line)) return true;
  if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1] ?? '')) return true;
  return false;
}

/** Parses a simple list starting at `start`; returns HTML and the next index. */
function renderList(lines: string[], start: number, ctx: BlockContext): { html: string; next: number } {
  interface Item {
    text: string;
    /** Rendered checkbox span for task list items, or null. */
    box: string | null;
    /** Continuation lines that belong to this item's first paragraph. */
    extra: string[];
    children: List[];
  }
  interface List {
    ordered: boolean;
    start: number;
    items: Item[];
  }
  interface Frame {
    list: List;
    indent: number;
  }

  const top: List[] = [];
  const stack: Frame[] = [];

  /** Attaches a new list to the last item of its parent list, or to the top level. */
  const attach = (list: List): void => {
    if (stack.length === 0) {
      top.push(list);
      return;
    }
    const parent = stack[stack.length - 1].list;
    const parentItem = parent.items[parent.items.length - 1];
    if (parentItem) parentItem.children.push(list);
    else parent.items.push({ text: '', box: null, extra: [], children: [list] });
  };

  const open = (ordered: boolean, startNum: number, indent: number): List => {
    const fresh: List = { ordered, start: startNum, items: [] };
    attach(fresh);
    stack.push({ list: fresh, indent });
    return fresh;
  };

  let i = start;
  while (i < lines.length) {
    const raw = lines[i];
    if (raw.trim() === '') {
      // A blank line ends the list unless the next non-blank line is another item.
      let j = i + 1;
      while (j < lines.length && lines[j].trim() === '') j++;
      if (j < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[j])) {
        i = j;
        continue;
      }
      break;
    }
    const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(raw);
    if (!m) {
      // Continuation line for the current item, or the end of the list.
      const frame = stack[stack.length - 1];
      const item = frame ? frame.list.items[frame.list.items.length - 1] : undefined;
      if (!item) break;
      if (/^ {0,3}(#{1,6})\s+/.test(raw) || /^ {0,3}(```|~~~)/.test(raw)) break;
      item.extra.push(raw.trim());
      i++;
      continue;
    }
    const indent = m[1].replace(/\t/g, '    ').length;
    const ordered = /\d/.test(m[2]);
    const startNum = ordered ? parseInt(m[2], 10) : 1;
    let text = m[3];
    let box: string | null = null;
    const task = /^\[([ xX])\]\s+(.*)$/.exec(text);
    if (task) {
      const done = task[1].toLowerCase() === 'x';
      box = `<span class="task-box${done ? ' is-done' : ''}" aria-hidden="true">${done ? '✓' : ''}</span>`;
      text = task[2];
    }

    while (stack.length > 0 && indent < stack[stack.length - 1].indent) stack.pop();
    const frame = stack[stack.length - 1];
    if (!frame) {
      open(ordered, startNum, indent);
    } else if (indent > frame.indent) {
      open(ordered, startNum, indent);
    } else if (frame.list.ordered !== ordered) {
      // A sibling list of the other kind at the same indentation.
      stack.pop();
      open(ordered, startNum, indent);
    }
    stack[stack.length - 1].list.items.push({ text, box, extra: [], children: [] });
    i++;
  }

  const renderItem = (item: Item): string => {
    const inline = renderInline([item.text, ...item.extra].filter(Boolean).join(' '), ctx);
    const body = item.box ? `${item.box} ${inline}` : inline;
    return `<li>${body}${item.children.map((child) => `\n${build(child)}`).join('')}</li>`;
  };

  const build = (list: List): string => {
    const tag = list.ordered ? 'ol' : 'ul';
    const startAttr = list.ordered && list.start !== 1 ? ` start="${list.start}"` : '';
    return `<${tag}${startAttr}>\n${list.items.map(renderItem).join('\n')}\n</${tag}>`;
  };

  return { html: top.map(build).join('\n'), next: i };
}

function renderBlocks(lines: string[], ctx: BlockContext): string {
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // blank
    if (trimmed === '') {
      i++;
      continue;
    }

    // HTML comment (strip)
    if (/^\s*<!--/.test(line)) {
      const endIdx = lines.findIndex((l, idx) => idx >= i && l.includes('-->'));
      i = endIdx === -1 ? i + 1 : endIdx + 1;
      continue;
    }

    // fenced code
    const fence = /^ {0,3}(```|~~~)\s*([\w+-]*)\s*$/.exec(line);
    if (fence) {
      const marker = fence[1];
      const lang = fence[2] ?? '';
      const codeLines: string[] = [];
      let j = i + 1;
      while (j < lines.length && !new RegExp(`^ {0,3}${marker.slice(0, 3)}`).test(lines[j])) {
        codeLines.push(lines[j]);
        j++;
      }
      out.push(renderCodeBlock(codeLines.join('\n'), lang));
      i = j < lines.length ? j + 1 : j;
      continue;
    }

    // horizontal rule
    if (/^ {0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }

    // heading
    const h = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) {
      const rawLevel = h[1].length;
      const text = h[2];
      if (rawLevel === 1 && ctx.skipFirstH1 && !ctx.skippedH1) {
        ctx.skippedH1 = true;
        i++;
        continue;
      }
      const level = Math.min(6, Math.max(2, rawLevel + ctx.headingOffset));
      const id = headingId(ctx, text);
      if (level === 2 || level === 3) {
        ctx.toc.push({ id, text: inlineToText(text), level });
      }
      out.push(`<h${level} id="${id}">${renderInline(text, ctx)}</h${level}>`);
      i++;
      continue;
    }

    // blockquote / callout
    if (/^ {0,3}>\s?/.test(line)) {
      const inner: string[] = [];
      let j = i;
      while (j < lines.length && /^ {0,3}>\s?/.test(lines[j])) {
        inner.push(lines[j].replace(/^ {0,3}>\s?/, ''));
        j++;
      }
      const first = inner[0] ?? '';
      const callout = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i.exec(first.trim());
      if (callout) {
        const meta = CALLOUT_LABELS[callout[1].toUpperCase()] ?? CALLOUT_LABELS.NOTE;
        const rest = [callout[2], ...inner.slice(1)];
        const body = renderBlocks(rest, ctx);
        out.push(
          `<aside class="callout callout-${meta.cls}" role="note"><p class="callout-label">${meta.label}</p>${body}</aside>`,
        );
      } else {
        out.push(`<blockquote>${renderBlocks(inner, ctx)}</blockquote>`);
      }
      i = j;
      continue;
    }

    // table
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitTableRow(line);
      const align = splitTableRow(lines[i + 1]).map((c) => {
        const t = c.trim();
        if (t.startsWith(':') && t.endsWith(':')) return 'center';
        if (t.endsWith(':')) return 'right';
        return 'left';
      });
      let j = i + 2;
      const rows: string[][] = [];
      while (j < lines.length && lines[j].trim() !== '' && lines[j].includes('|')) {
        rows.push(splitTableRow(lines[j]));
        j++;
      }
      const alignAttr = (idx: number) => {
        const a = align[idx] ?? 'left';
        return a === 'left' ? '' : ` style="text-align:${a}"`;
      };
      const thead = header.map((cell, idx) => `<th scope="col"${alignAttr(idx)}>${renderInline(cell, ctx)}</th>`).join('');
      const tbody = rows
        .map((r) => `<tr>${header.map((_, idx) => `<td${alignAttr(idx)}>${renderInline(r[idx] ?? '', ctx)}</td>`).join('')}</tr>`)
        .join('\n');
      out.push(
        `<div class="table-wrap"><table class="md-table"><thead><tr>${thead}</tr></thead><tbody>\n${tbody}\n</tbody></table></div>`,
      );
      i = j;
      continue;
    }

    // list
    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const res = renderList(lines, i, ctx);
      out.push(res.html);
      i = res.next;
      continue;
    }

    // paragraph
    const para: string[] = [trimmed];
    let j = i + 1;
    while (j < lines.length && !startsBlock(lines, j)) {
      para.push(lines[j].trim());
      j++;
    }
    out.push(`<p>${renderInline(para.join('\n'), ctx)}</p>`);
    i = j;
  }
  return out.join('\n');
}

/** Renders Markdown to HTML plus a table of contents from h2/h3 headings. */
export function renderMarkdown(markdown: string, options: MarkdownOptions = {}): MarkdownResult {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const ctx: BlockContext = {
    rewriteHref: options.rewriteHref ?? ((href) => href),
    toc: [],
    usedIds: new Map(),
    skipFirstH1: options.skipFirstH1 ?? false,
    skippedH1: false,
    headingOffset: options.headingOffset ?? 0,
  };
  const html = renderBlocks(lines, ctx);
  return { html, toc: ctx.toc };
}

/**
 * Rewrites links found in docs/*.md:
 *  - `./quickstart.md`, `quickstart.md`, `./scoring.md#caps` -> `/docs/<slug>/#caps`
 *  - `docs/<slug>.md` -> `/docs/<slug>/`
 *  - `../schema/x`, `../tasks/x`, `../CONTRIBUTING.md` -> GitHub blob on main
 *  - absolute, anchors, site paths: unchanged
 */
export function rewriteDocHref(href: string, repoUrl: string): string {
  const raw = href.trim();
  if (raw === '') return raw;
  if (raw.startsWith('#') || raw.startsWith('/')) return raw;
  if (/^(https?:|mailto:|tel:|data:)/i.test(raw)) return raw;
  const hashIdx = raw.indexOf('#');
  const pathPart = hashIdx === -1 ? raw : raw.slice(0, hashIdx);
  const hash = hashIdx === -1 ? '' : raw.slice(hashIdx);
  const clean = pathPart.replace(/^\.\//, '');
  const docRel = /^(?:docs\/)?([a-z0-9][a-z0-9-]*)\.md$/i.exec(clean);
  if (docRel) return `/docs/${docRel[1].toLowerCase()}/${hash}`;
  if (clean.startsWith('../')) {
    const rest = clean.replace(/^(\.\.\/)+/, '');
    return `${repoUrl}/blob/main/${rest}${hash}`;
  }
  return raw;
}

/** Truncates a Markdown string to plain text (for meta descriptions when needed). */
export function markdownSummary(markdown: string, max = 160): string {
  const text = inlineToText(
    markdown
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/^\s*[-*+]\s+/gm, '')
      .replace(/^\s*\d+[.)]\s+/gm, '')
      .replace(/\|/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
  return truncate(text, max);
}
