#!/usr/bin/env node
/**
 * Skillproof static site generator.
 *
 *   npx tsx site/generate.ts [--results <dir>] [--out <dir>] [--docs <dir>] [--quiet]
 *
 * Reads data/results/*.json (ResultDocument, schema 1.0) and docs/*.md, then
 * writes a self-contained static site. No network access, no database, no
 * client-side framework. Output is deterministic for the same inputs.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_URL, siteUrl } from '../src/core/config.js';
import { dateOnly, escapeXml } from '../src/core/util.js';
import { renderBadgeSvg } from '../src/report/badge.js';
import { gradeColor } from '../src/score/index.js';
import { basePathOf, prefixCssUrls, prefixHtmlUrls, rebaseResultUrls } from './lib/base.js';
import { buildSiteData, type SiteData } from './lib/data.js';
import { layout, type Chrome } from './lib/layout.js';
import { renderDocsIndex, renderDocPage } from './lib/pages/docs.js';
import { renderLanding } from './lib/pages/landing.js';
import { renderLeaderboard } from './lib/pages/leaderboard.js';
import { renderMethodPage } from './lib/pages/method.js';
import { renderNotFound } from './lib/pages/notfound.js';
import { renderResultPage, resultPath } from './lib/pages/result.js';

const SITE_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(SITE_DIR, '..');

interface Options {
  resultsDir: string;
  docsDir: string;
  outDir: string;
  quiet: boolean;
}

function parseArgs(argv: string[]): Options {
  const opts: Options = {
    resultsDir: join(ROOT, 'data', 'results'),
    docsDir: join(ROOT, 'docs'),
    outDir: join(SITE_DIR, 'dist'),
    quiet: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const v = argv[++i];
      if (!v) throw new Error(`Missing value for ${arg}`);
      return v;
    };
    if (arg === '--results') opts.resultsDir = resolve(next());
    else if (arg === '--out') opts.outDir = resolve(next());
    else if (arg === '--docs') opts.docsDir = resolve(next());
    else if (arg === '--quiet') opts.quiet = true;
    else if (arg === '--help' || arg === '-h') {
      console.log('Usage: tsx site/generate.ts [--results <dir>] [--out <dir>] [--docs <dir>] [--quiet]');
      process.exit(0);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return opts;
}

/** Refuse to clean a directory that is obviously not a build output folder. */
function assertSafeOutDir(outDir: string): void {
  const protectedDirs = [resolve('/'), resolve(homedir()), ROOT, SITE_DIR, join(ROOT, 'src'), join(ROOT, 'docs'), join(ROOT, 'data'), join(ROOT, 'tasks')];
  if (protectedDirs.includes(outDir) || outDir.length <= 4) {
    throw new Error(`Refusing to use ${outDir} as the output directory. Pass --out <dir> (default: site/dist).`);
  }
}

function write(file: string, content: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content, 'utf8');
}

function firstExisting(paths: string[]): string | null {
  for (const p of paths) {
    if (existsSync(p) && statSync(p).isFile()) return p;
  }
  return null;
}

/** Copies static assets into <out>/assets. */
function copyStatic(outDir: string, extra: { demoGif: string | null; ogImage: string | null }): number {
  const staticDir = join(SITE_DIR, 'static');
  const assetsDir = join(outDir, 'assets');
  mkdirSync(assetsDir, { recursive: true });
  let count = 0;
  const walk = (src: string, dest: string) => {
    if (!existsSync(src)) return;
    for (const name of readdirSync(src).sort()) {
      if (name.startsWith('.')) continue;
      const s = join(src, name);
      const d = join(dest, name);
      if (statSync(s).isDirectory()) {
        mkdirSync(d, { recursive: true });
        walk(s, d);
      } else {
        cpSync(s, d);
        count++;
      }
    }
  };
  walk(staticDir, assetsDir);
  if (extra.demoGif) {
    cpSync(extra.demoGif, join(assetsDir, 'demo.gif'));
    count++;
  }
  if (extra.ogImage) {
    cpSync(extra.ogImage, join(assetsDir, 'og.png'));
    count++;
  }
  // Publish the JSON Schema alongside the site so /schema/result.schema.json works.
  const schema = join(ROOT, 'schema', 'result.schema.json');
  if (existsSync(schema)) {
    const target = join(outDir, 'schema', 'result.schema.json');
    mkdirSync(dirname(target), { recursive: true });
    cpSync(schema, target);
    count++;
  }
  return count;
}

function buildSitemap(baseUrl: string, data: SiteData): string {
  const urls: Array<{ loc: string; lastmod?: string }> = [
    { loc: `${baseUrl}/` },
    { loc: `${baseUrl}/leaderboard/`, lastmod: data.lastCheckedAt ? dateOnly(data.lastCheckedAt) : undefined },
    { loc: `${baseUrl}/method/` },
    { loc: `${baseUrl}/docs/` },
    ...data.docs.map((d) => ({ loc: `${baseUrl}/docs/${d.slug}/` })),
    ...data.results.map((r) => ({ loc: `${baseUrl}/s/${resultPath(r)}/`, lastmod: dateOnly(r.checkedAt) })),
  ];
  const body = urls
    .map((u) => `  <url><loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `<lastmod>${escapeXml(u.lastmod)}</lastmod>` : ''}</url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

function shieldsEndpoint(grade: string, checkedAt: string, simulated: boolean): string {
  const color = gradeColor(grade as Parameters<typeof gradeColor>[0]).replace(/^#/, '').toLowerCase();
  return JSON.stringify({
    schemaVersion: 1,
    label: simulated ? 'skillproof demo' : 'skillproof',
    message: `${grade} · ${dateOnly(checkedAt)}`,
    color,
  });
}

export interface BuildSummary {
  outDir: string;
  pages: number;
  results: number;
  docs: number;
  simulated: number;
  assets: number;
}

export function buildSite(options: Partial<Options> = {}): BuildSummary {
  const opts: Options = {
    resultsDir: options.resultsDir ?? join(ROOT, 'data', 'results'),
    docsDir: options.docsDir ?? join(ROOT, 'docs'),
    outDir: options.outDir ?? join(SITE_DIR, 'dist'),
    quiet: options.quiet ?? false,
  };
  const outDir = resolve(opts.outDir);
  assertSafeOutDir(outDir);

  const warnings: string[] = [];
  const data = buildSiteData({
    resultsDir: opts.resultsDir,
    docsDir: opts.docsDir,
    repoUrl: REPO_URL,
    warn: (m) => {
      warnings.push(m);
      if (!opts.quiet) console.warn(m);
    },
  });

  const demoGif = firstExisting([join(opts.docsDir, 'assets', 'demo.gif'), join(SITE_DIR, 'static', 'demo.gif')]);
  const ogImage = firstExisting([join(opts.docsDir, 'assets', 'og.png'), join(SITE_DIR, 'static', 'og.png')]);

  // Clean and prepare the output folder.
  if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const baseUrl = siteUrl().replace(/\/+$/, '');
  const basePath = basePathOf(baseUrl);
  const emitHtml = (html: string) => prefixHtmlUrls(rebaseResultUrls(html, baseUrl), basePath);
  const chrome: Chrome = {
    baseUrl,
    basePath,
    repoUrl: REPO_URL,
    docs: data.docs,
    hasDemoGif: demoGif !== null,
    hasOgImage: ogImage !== null,
  };

  const assets = copyStatic(outDir, { demoGif, ogImage });
  // Fonts in site.css are root-absolute too; give them the same base path.
  const cssFile = join(outDir, 'assets', 'site.css');
  if (basePath && existsSync(cssFile)) {
    writeFileSync(cssFile, prefixCssUrls(readFileSync(cssFile, 'utf8'), basePath), 'utf8');
  }
  let pages = 0;

  // Landing, leaderboard, method, 404.
  write(join(outDir, 'index.html'), emitHtml(renderLanding(data, chrome)));
  pages++;
  write(join(outDir, 'leaderboard', 'index.html'), emitHtml(renderLeaderboard(data, chrome)));
  pages++;
  write(join(outDir, 'method', 'index.html'), emitHtml(renderMethodPage(chrome)));
  pages++;
  write(join(outDir, '404.html'), emitHtml(renderNotFound(chrome)));
  pages++;

  // Docs.
  write(join(outDir, 'docs', 'index.html'), emitHtml(renderDocsIndex(data, chrome)));
  pages++;
  for (const doc of data.docs) {
    write(join(outDir, 'docs', doc.slug, 'index.html'), emitHtml(renderDocPage(doc, data, chrome)));
    pages++;
  }

  // Result pages, raw JSON, badges and shields endpoints.
  for (const result of data.results) {
    const p = resultPath(result);
    const [owner, slug] = p.split('/') as [string, string];
    const pageDir = join(outDir, 's', owner, slug);
    write(join(pageDir, 'index.html'), emitHtml(renderResultPage(result, chrome)));
    write(join(pageDir, 'result.json'), rebaseResultUrls(JSON.stringify(result, null, 2) + '\n', baseUrl));
    write(
      join(outDir, 'badge', owner, `${slug}.svg`),
      renderBadgeSvg({
        grade: result.score.grade,
        score: result.score.total,
        date: result.checkedAt,
        simulated: result.engine.simulated === true,
      }),
    );
    write(join(outDir, 'badge', owner, `${slug}.json`), shieldsEndpoint(result.score.grade, result.checkedAt, result.engine.simulated === true) + '\n');
    pages++;
  }

  // Machine-readable index for the leaderboard page and for marketplaces.
  write(join(outDir, 'data', 'index.json'), JSON.stringify(data.rows, null, 2) + '\n');

  // sitemap.xml and robots.txt.
  write(join(outDir, 'sitemap.xml'), buildSitemap(baseUrl, data));
  write(join(outDir, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${baseUrl}/sitemap.xml\n`);

  const summary: BuildSummary = {
    outDir,
    pages,
    results: data.results.length,
    docs: data.docs.length,
    simulated: data.simulatedCount,
    assets,
  };
  if (!opts.quiet) {
    console.log(
      `[site] built ${summary.pages} pages (${summary.results} results, ${summary.docs} docs, ${summary.simulated} simulated), ${summary.assets} assets -> ${outDir}${basePath ? ` (base ${basePath})` : ''}${demoGif ? '' : ' (no demo.gif yet)'}`,
    );
  }
  return summary;
}

// Run as a CLI.
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    buildSite(opts);
  } catch (error) {
    console.error(`[site] ${(error as Error).message}`);
    process.exit(1);
  }
}
