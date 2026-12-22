/**
 * Loads the site's only inputs: result JSON files (data/results/*.json) and
 * documentation Markdown (docs/*.md). Nothing is fetched at build time.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Grade, ResultDocument, RiskLevel, TaskCategory, Verdict } from '../../src/core/types.js';
import { dateOnly, idToPath } from '../../src/core/util.js';
import { parseFrontmatter, renderMarkdown, rewriteDocHref, type TocEntry } from './markdown.js';

export const TASK_CATEGORIES: TaskCategory[] = ['coding', 'testing', 'docs', 'git', 'review'];
export const RISK_LEVELS: RiskLevel[] = ['LOW', 'MEDIUM', 'HIGH'];

/** Light index row: the exact shape written to /data/index.json and embedded for filters. */
export interface IndexRow {
  id: string;
  name: string;
  owner: string | null;
  repo: string | null;
  description: string;
  category: TaskCategory;
  score: number;
  grade: Grade;
  impactPp: number;
  ciLowPp: number;
  ciHighPp: number;
  risk: RiskLevel;
  checkedAt: string;
  simulated: boolean;
}

/** Extra fields the leaderboard needs in the browser. */
export interface LeaderboardRow extends IndexRow {
  path: string;
  verdict: Verdict;
  tokensDeltaPct: number | null;
  stepsDeltaPct: number | null;
  secondsDelta: number | null;
  costScore: number;
  adapter: string;
  adapterLabel: string;
}

export interface DocPage {
  slug: string;
  file: string;
  title: string;
  description: string;
  section: string;
  order: number;
  html: string;
  toc: TocEntry[];
  raw: string;
}

export interface AgentFacet {
  id: string;
  label: string;
  simulated: boolean;
  count: number;
}

export interface LeaderboardStats {
  count: number;
  categoryCount: number;
  medianScore: number;
  helpsCount: number;
  helpsShare: number;
  totalRuns: number;
  lastUpdated: string | null;
}

export interface SiteData {
  results: ResultDocument[];
  rows: IndexRow[];
  tableRows: LeaderboardRow[];
  docs: DocPage[];
  docSections: Array<{ name: string; docs: DocPage[] }>;
  simulatedCount: number;
  agents: AgentFacet[];
  categories: TaskCategory[];
  lastCheckedAt: string | null;
  stats: LeaderboardStats;
}

const EXCLUDED_DOCS = new Set(['plan', 'contracts', 'design', 'readme']);
const SECTION_ORDER = ['Start here', 'Platforms', 'Reference'];

export function docSectionRank(section: string): number {
  const idx = SECTION_ORDER.indexOf(section);
  return idx === -1 ? SECTION_ORDER.length : idx;
}

export function sortDocs(a: DocPage, b: DocPage): number {
  return docSectionRank(a.section) - docSectionRank(b.section) || a.order - b.order || a.title.localeCompare(b.title);
}

function looksLikeResult(value: unknown): value is ResultDocument {
  if (!value || typeof value !== 'object') return false;
  const d = value as Record<string, unknown>;
  if (d.schemaVersion !== '1.0') return false;
  if (typeof d.id !== 'string' || !d.id.includes('/')) return false;
  if (!d.skill || typeof d.skill !== 'object') return false;
  if (!d.impact || typeof d.impact !== 'object') return false;
  if (!d.score || typeof d.score !== 'object') return false;
  if (!d.risk || typeof d.risk !== 'object') return false;
  if (!d.engine || typeof d.engine !== 'object') return false;
  if (!Array.isArray(d.tasks) || d.tasks.length === 0) return false;
  if (!Array.isArray(d.runs) || d.runs.length === 0) return false;
  return true;
}

/** Sorts results by measured impact (desc), then score (desc), then id. */
export function compareResults(a: ResultDocument, b: ResultDocument): number {
  return (
    b.impact.deltaPp - a.impact.deltaPp ||
    b.score.total - a.score.total ||
    a.id.localeCompare(b.id)
  );
}

/** Reads every `*.json` result in a folder. Bad files are skipped with a warning. */
export function loadResults(resultsDir: string, warn: (message: string) => void = (m) => console.warn(m)): ResultDocument[] {
  if (!existsSync(resultsDir) || !statSync(resultsDir).isDirectory()) return [];
  const files = readdirSync(resultsDir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  const byId = new Map<string, ResultDocument>();
  for (const file of files) {
    try {
      const raw = readFileSync(join(resultsDir, file), 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (!looksLikeResult(parsed)) {
        warn(`[site] skipping ${file}: not a schema 1.0 result document`);
        continue;
      }
      byId.set(parsed.id, parsed);
    } catch (error) {
      warn(`[site] skipping ${file}: ${(error as Error).message}`);
    }
  }
  return [...byId.values()].sort(compareResults);
}

function categoryOf(result: ResultDocument): TaskCategory {
  const first = result.tasks[0]?.category;
  return first && TASK_CATEGORIES.includes(first) ? first : 'coding';
}

function safePath(id: string): string {
  return idToPath(id);
}

export function indexRow(result: ResultDocument): IndexRow {
  const path = safePath(result.id);
  const [owner, slug] = path.split('/') as [string, string];
  void slug;
  return {
    id: result.id,
    name: result.skill.name,
    owner: result.skill.owner ?? owner,
    repo: result.skill.repo,
    description: result.skill.description,
    category: categoryOf(result),
    score: result.score.total,
    grade: result.score.grade,
    impactPp: result.impact.deltaPp,
    ciLowPp: result.impact.ciLowPp,
    ciHighPp: result.impact.ciHighPp,
    risk: result.risk.level,
    checkedAt: result.checkedAt,
    simulated: result.engine.simulated === true,
  };
}

export function leaderboardRow(result: ResultDocument): LeaderboardRow {
  return {
    ...indexRow(result),
    path: safePath(result.id),
    verdict: result.score.verdict,
    tokensDeltaPct: result.cost.tokensDeltaPct,
    stepsDeltaPct: result.cost.stepsDeltaPct,
    secondsDelta: result.cost.secondsDelta,
    costScore: result.score.components.cost,
    adapter: result.engine.adapter,
    adapterLabel: result.engine.adapterLabel,
  };
}

/** Reads docs/*.md with frontmatter. Files without a title are ignored. */
export function loadDocs(docsDir: string, repoUrl: string): DocPage[] {
  if (!existsSync(docsDir) || !statSync(docsDir).isDirectory()) return [];
  const pages: DocPage[] = [];
  for (const file of readdirSync(docsDir).sort()) {
    if (!file.endsWith('.md')) continue;
    const slug = basename(file, '.md').toLowerCase();
    if (EXCLUDED_DOCS.has(slug)) continue;
    let raw: string;
    try {
      raw = readFileSync(join(docsDir, file), 'utf8');
    } catch {
      continue;
    }
    const { frontmatter, body, hasFrontmatter } = parseFrontmatter(raw);
    if (!hasFrontmatter) continue;
    const title = typeof frontmatter.title === 'string' ? frontmatter.title.trim() : '';
    if (!title) continue;
    const description = typeof frontmatter.description === 'string' ? frontmatter.description.trim() : '';
    const section = typeof frontmatter.section === 'string' && frontmatter.section.trim() ? frontmatter.section.trim() : 'Reference';
    const orderNum = Number(frontmatter.order);
    const order = Number.isFinite(orderNum) ? orderNum : 99;
    const rendered = renderMarkdown(body, {
      skipFirstH1: true,
      rewriteHref: (href) => rewriteDocHref(href, repoUrl),
    });
    pages.push({ slug, file, title, description, section, order, html: rendered.html, toc: rendered.toc, raw });
  }
  return pages.sort(sortDocs);
}

export function groupDocs(docs: DocPage[]): Array<{ name: string; docs: DocPage[] }> {
  const groups: Array<{ name: string; docs: DocPage[] }> = [];
  for (const doc of docs) {
    let group = groups.find((g) => g.name === doc.section);
    if (!group) {
      group = { name: doc.section, docs: [] };
      groups.push(group);
    }
    group.docs.push(doc);
  }
  return groups.sort((a, b) => docSectionRank(a.name) - docSectionRank(b.name) || a.name.localeCompare(b.name));
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function buildSiteData(options: { resultsDir: string; docsDir: string; repoUrl: string; warn?: (message: string) => void }): SiteData {
  const results = loadResults(options.resultsDir, options.warn);
  const rows = results.map(indexRow);
  const tableRows = results.map(leaderboardRow);
  const docs = loadDocs(options.docsDir, options.repoUrl);
  const docSections = groupDocs(docs);

  const simulatedCount = results.filter((r) => r.engine.simulated).length;
  const agentMap = new Map<string, AgentFacet>();
  for (const r of results) {
    const existing = agentMap.get(r.engine.adapter);
    if (existing) existing.count++;
    else agentMap.set(r.engine.adapter, { id: r.engine.adapter, label: r.engine.adapterLabel, simulated: r.engine.simulated, count: 1 });
  }
  const agents = [...agentMap.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const categories = TASK_CATEGORIES.filter((c) => rows.some((r) => r.category === c));
  const helpsCount = results.filter((r) => r.score.verdict === 'helps').length;
  const totalRuns = results.reduce((sum, r) => sum + r.runs.length, 0);
  const lastCheckedAt = results.reduce<string | null>((latest, r) => (!latest || r.checkedAt > latest ? r.checkedAt : latest), null);

  const stats: LeaderboardStats = {
    count: results.length,
    categoryCount: new Set(rows.map((r) => r.category)).size,
    medianScore: Math.round(median(rows.map((r) => r.score))),
    helpsCount,
    helpsShare: results.length > 0 ? helpsCount / results.length : 0,
    totalRuns,
    lastUpdated: lastCheckedAt ? dateOnly(lastCheckedAt) : null,
  };

  return { results, rows, tableRows, docs, docSections, simulatedCount, agents, categories, lastCheckedAt, stats };
}
