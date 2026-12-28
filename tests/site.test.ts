import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { basePathOf, prefixCssUrls, prefixHtmlUrls, rebaseResultUrls } from '../site/lib/base.js';
import { buildSite } from '../site/generate.js';

const FIXTURE = fileURLToPath(new URL('../fixtures/sample-result.json', import.meta.url));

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

/** Builds a one-result site from the shared fixture into a temp directory. */
function buildFixtureSite(siteUrl: string): string {
  const tmp = mkdtempSync(join(tmpdir(), 'skillproof-site-'));
  const resultsDir = join(tmp, 'results');
  const docsDir = join(tmp, 'docs');
  const outDir = join(tmp, 'dist');
  mkdirSync(resultsDir, { recursive: true });
  mkdirSync(docsDir, { recursive: true });
  cpSync(FIXTURE, join(resultsDir, 'sample.json'));
  withSiteUrl(siteUrl, () => buildSite({ resultsDir, docsDir, outDir, quiet: true }));
  return tmp;
}

test('site base: basePathOf returns the path of a site URL without a trailing slash', () => {
  assert.equal(basePathOf('https://skillproof.dev'), '');
  assert.equal(basePathOf('https://skillproof.dev/'), '');
  assert.equal(basePathOf('https://tanay-bot.github.io/skillproof'), '/skillproof');
  assert.equal(basePathOf('https://tanay-bot.github.io/skillproof/'), '/skillproof');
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

test('site base: rebaseResultUrls rewrites badge and page links, not other URLs', () => {
  const text =
    'svg https://skillproof.dev/badge/anthropics/pdf.svg page https://skillproof.dev/s/anthropics/pdf ' +
    'schema https://skillproof.dev/schema/result-1.0.schema.json';
  const moved = rebaseResultUrls(text, 'https://tanay-bot.github.io/skillproof/');
  assert.equal(
    moved,
    'svg https://tanay-bot.github.io/skillproof/badge/anthropics/pdf.svg page https://tanay-bot.github.io/skillproof/s/anthropics/pdf ' +
      'schema https://skillproof.dev/schema/result-1.0.schema.json',
  );
  assert.equal(rebaseResultUrls(text, 'https://skillproof.dev'), text);
});

test('site build: a subpath site URL prefixes links, assets and stored result URLs', () => {
  const tmp = buildFixtureSite('https://tanay-bot.github.io/skillproof/');
  try {
    const out = join(tmp, 'dist');

    const index = readFileSync(join(out, 'index.html'), 'utf8');
    assert.match(index, /<meta name="skillproof-base" content="\/skillproof">/);
    assert.match(index, /<link rel="stylesheet" href="\/skillproof\/assets\/site\.css">/);
    assert.match(index, /rel="canonical" href="https:\/\/tanay-bot\.github\.io\/skillproof\/"/);
    assert.match(index, /href="\/skillproof\/leaderboard\/"/);
    assert.doesNotMatch(index, /\b(?:href|src|data-href)="\/(?!skillproof\/)/);
    assert.ok(!index.includes('https://skillproof.dev/badge/'));
    assert.ok(!index.includes('https://skillproof.dev/s/'));

    const css = readFileSync(join(out, 'assets', 'site.css'), 'utf8');
    assert.match(css, /url\('\/skillproof\/assets\/fonts\/inter-var\.woff2'\)/);

    const page = readFileSync(join(out, 's', 'anthropics', 'pdf', 'index.html'), 'utf8');
    assert.match(page, /src="\/skillproof\/badge\/anthropics\/pdf\.svg"/);
    assert.match(page, /href="https:\/\/tanay-bot\.github\.io\/skillproof\/s\/anthropics\/pdf"/);
    assert.doesNotMatch(page, /\b(?:href|src|data-href)="\/(?!skillproof\/)/);

    const resultJson = JSON.parse(readFileSync(join(out, 's', 'anthropics', 'pdf', 'result.json'), 'utf8')) as {
      badges: { svg: string; page: string };
    };
    assert.equal(resultJson.badges.svg, 'https://tanay-bot.github.io/skillproof/badge/anthropics/pdf.svg');
    assert.equal(resultJson.badges.page, 'https://tanay-bot.github.io/skillproof/s/anthropics/pdf');

    const sitemap = readFileSync(join(out, 'sitemap.xml'), 'utf8');
    assert.match(sitemap, /https:\/\/tanay-bot\.github\.io\/skillproof\/leaderboard\//);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('site build: a domain-root site URL keeps root-absolute links and stored URLs', () => {
  const tmp = buildFixtureSite('https://skillproof.dev');
  try {
    const out = join(tmp, 'dist');
    const index = readFileSync(join(out, 'index.html'), 'utf8');
    assert.match(index, /<meta name="skillproof-base" content="">/);
    assert.match(index, /<link rel="stylesheet" href="\/assets\/site\.css">/);
    assert.match(index, /href="\/leaderboard\/"/);

    const css = readFileSync(join(out, 'assets', 'site.css'), 'utf8');
    assert.match(css, /url\('\/assets\/fonts\/inter-var\.woff2'\)/);

    const resultJson = JSON.parse(readFileSync(join(out, 's', 'anthropics', 'pdf', 'result.json'), 'utf8')) as {
      badges: { svg: string; page: string };
    };
    assert.equal(resultJson.badges.svg, 'https://skillproof.dev/badge/anthropics/pdf.svg');
    assert.equal(resultJson.badges.page, 'https://skillproof.dev/s/anthropics/pdf');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
