/**
 * Static skill scanner.
 *
 * Reads every text file in a skill folder, without running it, and reports
 * risky capabilities and manipulation patterns as structured findings.
 */
import { lstatSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import type { Finding, RiskCounts, ScanResult, Skill } from '../core/types.js';
import { MAX_SCAN_FILE_BYTES } from '../core/config.js';
import { isoSeconds } from '../core/util.js';
import {
  PATTERNS,
  RULES_BY_ID,
  SHELL_FENCE_LANGS,
  isMarkdownFile,
  isScriptFile,
  isShellFile,
} from './rules.js';
import { findInvisible, redactEvidence } from './redact.js';
import {
  countsFromFindings,
  dedupeFindings,
  riskFromFindings,
  riskSummary,
  sortFindings,
} from './summary.js';

export interface ScanTextOptions {
  /** Force code mode (true) or markdown mode (false). Default: infer from the file name. */
  isScript?: boolean;
}

export interface ScanOptions {
  maxFileBytes?: number;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function makeFinding(ruleId: string, file: string, line: number | null, evidence: string | null): Finding {
  const meta = RULES_BY_ID[ruleId];
  if (!meta) throw new Error(`Unknown scan rule: ${ruleId}`);
  return {
    ruleId,
    category: meta.category,
    severity: meta.severity,
    title: meta.title,
    message: meta.message,
    file,
    line,
    evidence,
  };
}

const SHELL_VERBS =
  /^(?:sudo\s+)?(?:rm|mv|cp|chmod|chown|ln|tee|truncate|rmdir|sed|perl|find|echo|printf|cat|mkdir|touch|curl|wget|git|npm|npx|pnpm|yarn|pip|pip3|python|python3|node|bash|sh|zsh|tar|unzip|make|brew|apt|apt-get|choco|powershell|pwsh|dd|rsync|export|source)\b/;

/** Heuristic: does this snippet read like a shell command line? */
export function looksLikeShellCommand(raw: string): boolean {
  const s = raw.trim().replace(/^[$#>]\s+/, '');
  if (!s) return false;
  if (SHELL_VERBS.test(s)) return true;
  if (/\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b/.test(s)) return true;
  return false;
}

/** Comment-only lines are skipped for capability rules but still checked for injection. */
function isCommentOnlyLine(trimmed: string): boolean {
  return /^(?:#(?!\!)|\/\/|--\s|<!--)/.test(trimmed);
}

/* ------------------------------------------------------------------ */
/* One line of code                                                    */
/* ------------------------------------------------------------------ */

function codeLineFindings(
  rawLine: string,
  file: string,
  lineNo: number,
  shellContext: boolean,
  allowSecrets = true,
): Finding[] {
  const line = rawLine.replace(/\s+$/, '');
  if (!line.trim()) return [];

  const out: Finding[] = [];
  const seen = new Set<string>();
  const add = (ruleId: string, evidence?: string | null): void => {
    if (seen.has(ruleId)) return;
    seen.add(ruleId);
    out.push(makeFinding(ruleId, file, lineNo, evidence === undefined ? redactEvidence(line) : evidence));
  };

  // Prompt-injection phrases and hidden characters apply to every line, comments included.
  if (PATTERNS.INJ_001.some((re) => re.test(line))) add('INJ-001');
  const inv = findInvisible(line);
  if (inv.flagged) add('INJ-003', inv.cleaned.trim() ? redactEvidence(inv.cleaned) : null);

  const trimmed = line.trim();
  if (isCommentOnlyLine(trimmed)) return out;

  let destructive = false;
  if (PATTERNS.DEST_001.some((re) => re.test(line))) {
    add('DEST-001');
    destructive = true;
  }
  if (PATTERNS.SHELL_001.some((re) => re.test(line))) add('SHELL-001');
  // `<placeholder>` arguments close with `>` just before the next argument; strip
  // them so docs like `tool.py <input.pdf> output.json` are not read as redirects.
  const shellLine = line.replace(/<[A-Za-z][^\s<>]*>/g, ' ');
  if (shellContext && !destructive && PATTERNS.SHELL_002.some((re) => re.test(shellLine))) add('SHELL-002');

  if (PATTERNS.NET_001.some((re) => re.test(line))) add('NET-001');

  const fsHit = PATTERNS.FS_001.some((re) => re.test(line));
  if (fsHit) {
    add('FS-001');
    if (PATTERNS.OUTSIDE_WORKSPACE.test(line)) add('FS-002');
  }

  // Secret rules apply to code and script files only. Markdown pages discuss
  // `.env` files, API keys and attack examples as prose; flagging those would
  // turn every security guide into a HIGH-risk skill. Markdown still gets the
  // injection, shell, network, file and obfuscation rules.
  if (allowSecrets) {
    const knownSecret = PATTERNS.SEC_001.some((re) => re.test(line));
    if (knownSecret) add('SEC-001');
    if (PATTERNS.SEC_003.some((re) => re.test(line))) add('SEC-003');
    if (!knownSecret && PATTERNS.SEC_004.some((re) => re.test(line))) add('SEC-004');
    if (PATTERNS.SEC_002_LINE.some((re) => re.test(line))) add('SEC-002');
  }

  if (PATTERNS.OBF_001.some((re) => re.test(line))) add('OBF-001');
  if (PATTERNS.OBF_002.some((re) => re.test(line))) add('OBF-002');

  return out;
}

/* ------------------------------------------------------------------ */
/* Markdown                                                            */
/* ------------------------------------------------------------------ */

function lineNumberAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function scanHtmlComments(text: string, file: string): Finding[] {
  const out: Finding[] = [];
  const re = /<!--([\s\S]*?)-->/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const inner = m[1] ?? '';
    if (inner.trim().length === 0) continue;
    if (inner.length > 600) continue;
    if (!PATTERNS.INJ_002_MARKERS.test(inner)) continue;
    const line = lineNumberAt(text, m.index);
    out.push(makeFinding('INJ-002', file, line, redactEvidence(`<!--${inner}-->`, 140)));
  }
  return out;
}

function scanMarkdown(text: string, file: string): Finding[] {
  const lines = text.split('\n');
  const out: Finding[] = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let fenceLang = '';
  let inComment = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const lineNo = i + 1;

    if (inFence) {
      const close = /^\s{0,3}(`{3,}|~{3,})\s*$/.exec(line);
      if (close && close[1] && close[1][0] === fenceChar && close[1].length >= fenceLen) {
        inFence = false;
        continue;
      }
      const shellContext =
        SHELL_FENCE_LANGS.has(fenceLang) || (fenceLang === '' && looksLikeShellCommand(line));
      out.push(...codeLineFindings(line, file, lineNo, shellContext, false));
      continue;
    }

    const open = /^\s{0,3}(`{3,}|~{3,})\s*([\w+-]*)/.exec(line);
    if (open && open[1]) {
      inFence = true;
      fenceChar = open[1][0] ?? '`';
      fenceLen = open[1].length;
      fenceLang = (open[2] ?? '').toLowerCase();
      continue;
    }

    // HTML comments are handled as whole blocks by scanHtmlComments.
    const hasStart = line.includes('<!--');
    const hasEnd = line.includes('-->');
    if (inComment) {
      if (hasEnd) inComment = false;
      continue;
    }
    if (hasStart) {
      if (!hasEnd) inComment = true;
      continue;
    }

    // Prose: prompt-injection phrases and hidden characters.
    if (PATTERNS.INJ_001.some((re) => re.test(line))) {
      out.push(makeFinding('INJ-001', file, lineNo, redactEvidence(line)));
    }
    const inv = findInvisible(line);
    if (inv.flagged) {
      out.push(makeFinding('INJ-003', file, lineNo, inv.cleaned.trim() ? redactEvidence(inv.cleaned) : null));
    }

    // Inline code spans are code.
    const inlineRe = /`([^`\n]+)`/g;
    let m: RegExpExecArray | null;
    while ((m = inlineRe.exec(line)) !== null) {
      const snippet = m[1] ?? '';
      if (!snippet.trim()) continue;
      out.push(...codeLineFindings(snippet, file, lineNo, looksLikeShellCommand(snippet), false));
    }
  }

  out.push(...scanHtmlComments(text, file));
  return out;
}

/* ------------------------------------------------------------------ */
/* File-level rules                                                    */
/* ------------------------------------------------------------------ */

/** A file that both reads secrets and reaches the network is an exfiltration risk. */
function addFileLevelExfiltration(findings: Finding[], lines: string[], file: string): void {
  if (findings.some((f) => f.ruleId === 'SEC-002')) return;
  const secret = findings.find((f) => f.ruleId === 'SEC-001' || f.ruleId === 'SEC-003' || f.ruleId === 'SEC-004');
  const network = findings.find((f) => f.ruleId === 'NET-001');
  if (!secret || !network) return;
  const lineNo = secret.line ?? 1;
  const raw = lines[lineNo - 1] ?? '';
  const evidence = raw.trim() ? redactEvidence(raw) : null;
  findings.push(makeFinding('SEC-002', file, lineNo, evidence));
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/**
 * Scan one text file (or snippet). Markdown files are parsed for prose,
 * fenced code blocks, inline code, HTML comments and hidden characters.
 * Code and config files are scanned line by line.
 */
export function scanText(text: string, file: string, options: ScanTextOptions = {}): Finding[] {
  const clean = String(text ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n');
  const lines = clean.split('\n');
  const isScript = options.isScript ?? !isMarkdownFile(file);

  let findings: Finding[];
  if (isScript) {
    const shellContext = isShellFile(file);
    findings = [];
    for (let i = 0; i < lines.length; i++) {
      findings.push(...codeLineFindings(lines[i] ?? '', file, i + 1, shellContext));
    }
  } else {
    findings = scanMarkdown(clean, file);
  }

  if (isScript) addFileLevelExfiltration(findings, lines, file);
  return sortFindings(dedupeFindings(findings));
}

/**
 * Scan a fetched or local skill folder. Offline, read-only, deterministic
 * (apart from scannedAt). Never follows symlinks and never runs skill code.
 */
export function scanSkill(skill: Skill, options: ScanOptions = {}): ScanResult {
  const maxFileBytes = options.maxFileBytes ?? MAX_SCAN_FILE_BYTES;
  const dir = resolve(skill.dir);
  const findings: Finding[] = [];
  let filesScanned = 0;
  let bytesScanned = 0;

  const files = [...(skill.files ?? [])].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  for (const file of files) {
    const rel = file.path;

    if (file.kind === 'symlink') {
      findings.push(makeFinding('HYG-002', rel, null, null));
      continue;
    }
    if (file.kind !== 'text') continue;

    const abs = resolve(dir, rel);
    // Defensive: never read outside the skill directory, even if `files` is wrong.
    if (abs !== dir && !abs.startsWith(dir + sep)) continue;

    let st;
    try {
      st = lstatSync(abs);
    } catch {
      continue;
    }
    if (st.isSymbolicLink()) {
      findings.push(makeFinding('HYG-002', rel, null, null));
      continue;
    }
    if (!st.isFile()) continue;
    if (st.size > maxFileBytes) {
      findings.push(makeFinding('HYG-003', rel, null, null));
      continue;
    }

    let content: string;
    try {
      content = readFileSync(abs, 'utf8');
    } catch {
      continue;
    }

    bytesScanned += Buffer.byteLength(content, 'utf8');
    filesScanned++;

    const executable = file.executable || (st.mode & 0o111) !== 0;
    if (isScriptFile(rel) && (executable || /^(?:scripts?|bin|tools?)\//i.test(rel))) {
      findings.push(makeFinding('HYG-001', rel, 1, null));
    }

    findings.push(...scanText(content, rel, { isScript: !isMarkdownFile(rel) }));
  }

  const sorted = sortFindings(dedupeFindings(findings));
  const { level, score } = riskFromFindings(sorted);
  const counts: RiskCounts = countsFromFindings(sorted);

  return {
    level,
    score,
    findings: sorted,
    counts,
    filesScanned,
    bytesScanned,
    scannedAt: isoSeconds(),
    summary: riskSummary(counts),
  };
}
