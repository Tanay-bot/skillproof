import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_URL } from '../src/core/types.js';
import { basePathOf, prefixCssUrls, prefixHtmlUrls, rebaseResultUrls } from '../site/lib/base.js';
import { buildSite } from '../site/generate.js';

const FIXTURE = fileURLToPath(new URL('../fixtures/sample-result.json', import.meta.url));
const ROOT_ATTR = /\b(?:href|src|poster|action|formaction|data-href)="(\/(?!\/)[^"]*)"/g;

function withSiteUrl<T>(value: string | undefined, fn: () => T): T {
  const previous = process.env.SKILLPROOF_SITE_URL;
  if (value === undefined) delete process.env.SKILLPROOF_SITE_URL;
  else process.env.SKILLPROOF_SITE_URL = value;
  try {
    return fn();
  } finally {
    if (previous === undefined) delete process.env.SKILLPROOF_SITE_URL;
    else process.env.SKILLPROOF_SITE_URL = previous;
  }
}

/** Builds a one-result, one-doc site from fixtures into a temp directory. */
function buildFixtureSite(siteUrl: string | undefined): string {
  const tmp = mkdtempSync(join(tmpdir(), 'skillproof-site-'));
  const resultsDir = join(tmp, 'results');
  const docsDir = join(tmp, 'docs');
  const outDir = join(tmp, 'dist');
  mkdirSync(resultsDir, { recursive: true });
  mkdirSync(docsDir, { recursive: true });
  cpSync(FIXTURE, join(resultsDir, 'sample.json'));
  writeFileSync(
    join(docsDir, 'test-page.md'),
    '---\ntitle: "Test page"\ndescription: "Fixture doc."\nsection: "Reference"\norder: 1\n---\n\n# Test page\n\nSee [Scoring](./scoring.md) and [the home page](/).\n',
    'utf8',
  );
  withSiteUrl(siteUrl, () => buildSite({ resultsDir, docsDir, outDir, quiet: true }));
  return tmp;
}

function htmlFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...htmlFiles(p));
    else if (name.endsWith('.html')) out.push(p);
  }
  return out;
}

/** Returns every root-absolute attribute value in the tree that lacks the prefix. */
function unprefixedAttrs(outDir: string, prefix: string): string[] {
  const bad: string[] = [];
  for (const file of htmlFiles(outDir)) {
    const html = readFileSync(file, 'utf8');
    for (const match of html.matchAll(ROOT_ATTR)) {
      const value = match[1];
      if (value !== prefix && !value.startsWith(`${prefix}/`)) bad.push(`${file}: ${value}`);
    }
  }
  return bad;
}

test('site base: basePathOf returns the path of a site URL without a trailing slash', () => {
  assert.equal(basePathOf('https://example.test'), '');
  assert.equal(basePathOf('https://example.test/'), '');
  assert.equal(basePathOf(SITE_URL), '/skillproof');
  assert.equal(basePathOf(`${SITE_URL}/`), '/skillproof');
  assert.equal(basePathOf('https://example.test/a/b/'), '/a/b');
  assert.equal(basePathOf('not a url'), '');
});

test('site base: prefixHtmlUrls prefixes root-absolute URLs only, once', () => {
  const html =
    '<a href="/leaderboard/">L</a><img src="/assets/a.png"><tr data-href="/s/a/b/">' +
    '<a href="https://github.com/x">G</a><a href="//cdn.test/x">P</a><a href="#main">S</a>';
  const once = prefixHtmlUrls(html, '/skillproof');
  assert.ok(once.includes('<a href="/skillproof/leaderboard/">L</a>'));
  assert.ok(once.includes('<img src="/skillproof/assets/a.png">'));
  assert.ok(once.includes('data-href="/skillproof/s/a/b/"'));
  assert.ok(once.includes('<a href="https://github.com/x">G</a>'));
  assert.ok(once.includes('<a href="//cdn.test/x">P</a>'));
  assert.ok(once.includes('<a href="#main">S</a>'));
  assert.equal(prefixHtmlUrls(once, '/skillproof'), once);
  assert.equal(prefixHtmlUrls(html, ''), html);
});

test('site base: prefixCssUrls prefixes root-absolute font URLs only', () => {
  const css =
    "@font-face { src: url('/assets/fonts/inter.woff2') format('woff2'); }\n" +
    '.a { background: url("/assets/bg.png"); }\n' +
    '.b { background: url(/assets/c.png); }\n' +
    '.c { background: url(https://cdn.test/d.png); }\n' +
    '.d { background: url(data:image/png;base64,AAAA); }';
  const out = prefixCssUrls(css, '/skillproof');
  assert.ok(out.includes("url('/skillproof/assets/fonts/inter.woff2')"));
  assert.ok(out.includes('url("/skillproof/assets/bg.png")'));
  assert.ok(out.includes('url(/skillproof/assets/c.png)'));
  assert.ok(out.includes('url(https://cdn.test/d.png)'));
  assert.ok(out.includes('url(data:image/png;base64,AAAA)'));
  assert.equal(prefixCssUrls(out, '/skillproof'), out);
  assert.equal(prefixCssUrls(css, ''), css);
});

test('site base: rebaseResultUrls rewrites stored badge and page links, not other URLs', () => {
  const text =
    `svg ${SITE_URL}/badge/anthropics/pdf.svg page ${SITE_URL}/s/anthropics/pdf ` +
    `schema ${SITE_URL}/schema/result.schema.json`;
  const moved = rebaseResultUrls(text, 'https://skillproof.dev/');
  assert.equal(
    moved,
    'svg https://skillproof.dev/badge/anthropics/pdf.svg page https://skillproof.dev/s/anthropics/pdf ' +
      `schema ${SITE_URL}/schema/result.schema.json`,
  );
  assert.equal(rebaseResultUrls(text, `${SITE_URL}/`), text);
});

test('site build: a subpath site URL prefixes every HTML/CSS/doc link and keeps result URLs on the site', () => {
  const tmp = buildFixtureSite(`${SITE_URL}/`);
  try {
    const out = join(tmp, 'dist');

    const index = readFileSync(join(out, 'index.html'), 'utf8');
    assert.match(index, /<meta name="skillproof-base" content="\/skillproof">/);
    assert.match(index, /<link rel="stylesheet" href="\/skillproof\/assets\/site\.css">/);
    assert.match(index, /rel="canonical" href="https:\/\/tanay-bot\.github\.io\/skillproof\/"/);
    assert.match(index, /href="\/skillproof\/leaderboard\/"/);

    // No page anywhere in the output keeps a root-absolute URL without the prefix.
    assert.deepEqual(unprefixedAttrs(out, '/skillproof'), []);

    const doc = readFileSync(join(out, 'docs', 'test-page', 'index.html'), 'utf8');
    assert.match(doc, /href="\/skillproof\/docs\/scoring\/"/);
    assert.match(doc, /href="\/skillproof\/"/);

    const css = readFileSync(join(out, 'assets', 'site.css'), 'utf8');
    assert.match(css, /url\('\/skillproof\/assets\/fonts\/inter-var\.woff2'\)/);

    const js = readFileSync(join(out, 'assets', 'site.js'), 'utf8');
    assert.ok(js.includes('meta[name="skillproof-base"]'));
    assert.ok(js.includes("basePath + '/s/'"));

    const page = readFileSync(join(out, 's', 'anthropics', 'pdf', 'index.html'), 'utf8');
    assert.match(page, /src="\/skillproof\/badge\/anthropics\/pdf\.svg"/);
    assert.ok(page.includes(`href="${SITE_URL}/s/anthropics/pdf"`));
    assert.ok(!page.includes('https://skillproof.dev/'));

    const resultJson = JSON.parse(readFileSync(join(out, 's', 'anthropics', 'pdf', 'result.json'), 'utf8')) as {
      badges: { svg: string; page: string };
    };
    assert.equal(resultJson.badges.svg, `${SITE_URL}/badge/anthropics/pdf.svg`);
    assert.equal(resultJson.badges.page, `${SITE_URL}/s/anthropics/pdf`);

    const sitemap = readFileSync(join(out, 'sitemap.xml'), 'utf8');
    assert.match(sitemap, /https:\/\/tanay-bot\.github\.io\/skillproof\/leaderboard\//);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('site build: a custom domain at a root keeps root-absolute links and rebases stored result URLs', () => {
  const tmp = buildFixtureSite('https://skillproof.dev');
  try {
    const out = join(tmp, 'dist');
    const index = readFileSync(join(out, 'index.html'), 'utf8');
    assert.match(index, /<meta name="skillproof-base" content="">/);
    assert.match(index, /<link rel="stylesheet" href="\/assets\/site\.css">/);
    assert.match(index, /rel="canonical" href="https:\/\/skillproof\.dev\/"/);
    assert.match(index, /href="\/leaderboard\/"/);
    assert.deepEqual(unprefixedAttrs(out, ''), []);

    const css = readFileSync(join(out, 'assets', 'site.css'), 'utf8');
    assert.match(css, /url\('\/assets\/fonts\/inter-var\.woff2'\)/);

    const page = readFileSync(join(out, 's', 'anthropics', 'pdf', 'index.html'), 'utf8');
    assert.ok(page.includes('href="https://skillproof.dev/s/anthropics/pdf"'));
    assert.ok(!page.includes(`${SITE_URL}/badge/`));
    assert.ok(!page.includes(`${SITE_URL}/s/`));

    const resultJson = JSON.parse(readFileSync(join(out, 's', 'anthropics', 'pdf', 'result.json'), 'utf8')) as {
      badges: { svg: string; page: string };
    };
    assert.equal(resultJson.badges.svg, 'https://skillproof.dev/badge/anthropics/pdf.svg');
    assert.equal(resultJson.badges.page, 'https://skillproof.dev/s/anthropics/pdf');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('site build: with no override, the default site URL is the live Pages URL', () => {
  const tmp = buildFixtureSite(undefined);
  try {
    const out = join(tmp, 'dist');
    const index = readFileSync(join(out, 'index.html'), 'utf8');
    assert.equal(SITE_URL, 'https://tanay-bot.github.io/skillproof');
    assert.match(index, /<meta name="skillproof-base" content="\/skillproof">/);
    assert.match(index, /rel="canonical" href="https:\/\/tanay-bot\.github\.io\/skillproof\/"/);
    assert.match(index, /<link rel="stylesheet" href="\/skillproof\/assets\/site\.css">/);
    assert.deepEqual(unprefixedAttrs(out, '/skillproof'), []);

    const resultJson = JSON.parse(readFileSync(join(out, 's', 'anthropics', 'pdf', 'result.json'), 'utf8')) as {
      badges: { svg: string; page: string };
    };
    assert.equal(resultJson.badges.page, `${SITE_URL}/s/anthropics/pdf`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
