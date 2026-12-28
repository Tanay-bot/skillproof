/**
 * Shared page shell: <head>, header, footer, terminal, notices, CTA band.
 */
import { escapeHtml } from '../../src/core/util.js';
import { logoMarkSvg } from './charts.js';
import type { DocPage } from './data.js';

export interface Chrome {
  baseUrl: string;
  /** Path prefix when the site is served from a subpath, e.g. "/skillproof". Empty at a domain root. */
  basePath: string;
  repoUrl: string;
  docs: DocPage[];
  hasDemoGif: boolean;
  hasOgImage: boolean;
  /** Extra stylesheet paths (root-absolute), optional. */
  extraCss?: string[];
}

export interface PageMeta {
  /** Page title. "Skillproof" is appended unless it is already present. */
  title: string;
  description: string;
  /** Root-absolute path, e.g. "/leaderboard/". */
  path: string;
  bodyClass?: string;
  ogType?: string;
  noindex?: boolean;
}

export function docHref(chrome: Chrome, slug: string): string {
  return chrome.docs.some((d) => d.slug === slug) ? `/docs/${slug}/` : '/docs/';
}

export function docExists(chrome: Chrome, slug: string): boolean {
  return chrome.docs.some((d) => d.slug === slug);
}

const NAV: Array<{ label: string; href: string; match: (path: string) => boolean }> = [
  { label: 'Leaderboard', href: '/leaderboard/', match: (p) => p.startsWith('/leaderboard') },
  { label: 'Method', href: '/method/', match: (p) => p.startsWith('/method') },
  { label: 'Docs', href: '/docs/', match: (p) => p.startsWith('/docs') },
];

function navLinks(chrome: Chrome, currentPath: string, mobile = false): string {
  const links = NAV.map((item) => {
    const active = item.match(currentPath);
    return `<a href="${item.href}"${active ? ' class="is-active" aria-current="page"' : ''}>${item.label}</a>`;
  });
  links.push(
    `<a class="nav-ext" href="${escapeHtml(chrome.repoUrl)}" rel="noopener">GitHub <span aria-hidden="true">↗</span></a>`,
  );
  return `<nav class="${mobile ? 'mobile-nav-panel' : 'site-nav'}" aria-label="${mobile ? 'Mobile' : 'Primary'}">${links.join('')}</nav>`;
}

export function siteHeader(chrome: Chrome, currentPath: string): string {
  return [
    `<header class="site-header">`,
    `  <div class="container header-inner">`,
    `    <a class="brand" href="/" aria-label="Skillproof home">`,
    `      ${logoMarkSvg()}`,
    `      <span class="brand-word">skillproof</span>`,
    `      <span class="brand-ver">v0.1</span>`,
    `    </a>`,
    `    ${navLinks(chrome, currentPath, false)}`,
    `    <details class="mobile-nav">`,
    `      <summary aria-label="Open menu"><span class="mobile-nav-bars" aria-hidden="true"></span><span>Menu</span></summary>`,
    `      ${navLinks(chrome, currentPath, true)}`,
    `    </details>`,
    `  </div>`,
    `</header>`,
  ].join('\n');
}

export function siteFooter(chrome: Chrome): string {
  const r = escapeHtml(chrome.repoUrl);
  const docs = [
    `<a href="${docHref(chrome, 'how-it-works')}">How it works</a>`,
    `<a href="${docHref(chrome, 'scoring')}">Scoring &amp; statistics</a>`,
    `<a href="${docHref(chrome, 'scan-rules')}">Scan rules</a>`,
    `<a href="${docHref(chrome, 'result-format')}">Result format</a>`,
  ];
  const platforms = [
    `<a href="${docHref(chrome, 'claude-code')}">Claude Code</a>`,
    `<a href="${docHref(chrome, 'codex')}">Codex</a>`,
    `<a href="${docHref(chrome, 'cursor')}">Cursor</a>`,
    `<a href="${docHref(chrome, 'opencode')}">OpenCode</a>`,
  ];
  return [
    `<footer class="site-footer">`,
    `  <div class="container">`,
    `    <div class="footer-grid">`,
    `      <div class="footer-brand">`,
    `        <div class="footer-brand-row">${logoMarkSvg('logo-mark footer-mark')}<span class="footer-word">skillproof</span></div>`,
    `        <p class="footer-tag">Measure, do not judge.</p>`,
    `        <p class="footer-note">A test suite and trust badge for AI agent skills. Free to check, free to see. The method is public.</p>`,
    `      </div>`,
    `      <div class="footer-col">`,
    `        <h2 class="footer-h">Product</h2>`,
    `        <a href="/leaderboard/">Leaderboard</a>`,
    `        <a href="/method/">How skills are ranked</a>`,
    `        <a href="${docHref(chrome, 'quickstart')}">Check your skill in 60 seconds</a>`,
    `        <a href="${docHref(chrome, 'tasks')}">Task library</a>`,
    `      </div>`,
    `      <div class="footer-col">`,
    `        <h2 class="footer-h">Docs</h2>`,
    ...docs.map((d) => `        ${d}`),
    ...platforms.map((d) => `        ${d}`),
    `      </div>`,
    `      <div class="footer-col">`,
    `        <h2 class="footer-h">Project</h2>`,
    `        <a href="${r}" rel="noopener">GitHub</a>`,
    `        <a href="${r}/blob/main/CONTRIBUTING.md" rel="noopener">Contributing</a>`,
    `        <a href="${r}/blob/main/ROADMAP.md" rel="noopener">Roadmap</a>`,
    `        <a href="${r}/blob/main/LICENSE" rel="noopener">MIT License</a>`,
    `        <a href="${r}/issues?q=label%3A%22good+first+issue%22" rel="noopener">Good first issues</a>`,
    `      </div>`,
    `    </div>`,
    `    <div class="footer-base">`,
    `      <p>© 2026 Skillproof contributors · MIT License</p>`,
    `      <p class="footer-provenance">Every grade links to raw runs. Rows marked <span class="mono">demo</span> come from the offline simulator: they are previews, not measurements.</p>`,
    `    </div>`,
    `  </div>`,
    `</footer>`,
  ].join('\n');
}

/** Builds a full HTML document. */
export function layout(meta: PageMeta, body: string, chrome: Chrome): string {
  const title = meta.title.includes('Skillproof') ? meta.title : `${meta.title} — Skillproof`;
  const path = meta.path.startsWith('/') ? meta.path : `/${meta.path}`;
  const canonical = `${chrome.baseUrl}${path}`;
  const desc = escapeHtml(meta.description);
  const head: string[] = [
    `<!doctype html>`,
    `<html lang="en">`,
    `<head>`,
    `  <meta charset="utf-8">`,
    `  <meta name="viewport" content="width=device-width, initial-scale=1">`,
    `  <meta name="skillproof-base" content="${escapeHtml(chrome.basePath)}">`,
    `  <title>${escapeHtml(title)}</title>`,
    `  <meta name="description" content="${desc}">`,
    meta.noindex ? `  <meta name="robots" content="noindex">` : '',
    `  <link rel="canonical" href="${escapeHtml(canonical)}">`,
    `  <meta name="theme-color" content="#F4F1E8">`,
    `  <meta property="og:site_name" content="Skillproof">`,
    `  <meta property="og:type" content="${escapeHtml(meta.ogType ?? 'website')}">`,
    `  <meta property="og:title" content="${escapeHtml(title)}">`,
    `  <meta property="og:description" content="${desc}">`,
    `  <meta property="og:url" content="${escapeHtml(canonical)}">`,
    chrome.hasOgImage ? `  <meta property="og:image" content="${escapeHtml(chrome.baseUrl)}/assets/og.png">` : '',
    chrome.hasOgImage ? `  <meta property="og:image:width" content="1200">` : '',
    chrome.hasOgImage ? `  <meta property="og:image:height" content="630">` : '',
    `  <meta name="twitter:card" content="${chrome.hasOgImage ? 'summary_large_image' : 'summary'}">`,
    `  <meta name="twitter:title" content="${escapeHtml(title)}">`,
    `  <meta name="twitter:description" content="${desc}">`,
    `  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">`,
    `  <link rel="preload" href="/assets/fonts/inter-var.woff2" as="font" type="font/woff2" crossorigin>`,
    `  <link rel="preload" href="/assets/fonts/instrument-serif-400.woff2" as="font" type="font/woff2" crossorigin>`,
    `  <link rel="stylesheet" href="/assets/site.css">`,
    `</head>`,
    `<body${meta.bodyClass ? ` class="${escapeHtml(meta.bodyClass)}"` : ''}>`,
  ];
  const tail = [
    `  <script src="/assets/site.js" defer></script>`,
    `</body>`,
    `</html>`,
  ];
  return [...head, `<a class="skip-link" href="#main">Skip to content</a>`, siteHeader(chrome, path), `<main id="main">`, body, `</main>`, siteFooter(chrome), ...tail, ''].join('\n');
}

/** A dark terminal panel with a copy button. */
export function terminal(command: string, options: { label?: string; comment?: string } = {}): string {
  const label = options.label ?? 'zsh — skillproof';
  return [
    `<div class="terminal">`,
    `  <div class="terminal-bar"><span class="terminal-title">${escapeHtml(label)}</span><button class="copy-btn terminal-copy" type="button" data-copy="${escapeHtml(command)}" aria-label="Copy command">Copy</button></div>`,
    `  <pre class="terminal-body"><span class="t-line"><span class="t-prompt" aria-hidden="true">$</span> <span class="t-cmd">${escapeHtml(command)}</span></span>${options.comment ? `\n<span class="t-comment"># ${escapeHtml(options.comment)}</span>` : ''}</pre>`,
    `</div>`,
  ].join('\n');
}

/** Notice bar for preview data and other honest caveats. */
export function noticeBar(html: string, tone: 'preview' | 'info' = 'preview'): string {
  return `<div class="notice notice-${tone}" role="note"><span class="notice-mark" aria-hidden="true">!</span><p>${html}</p></div>`;
}

/** Closing call-to-action band. */
export function ctaBand(chrome: Chrome): string {
  const href = docHref(chrome, 'quickstart');
  return [
    `<section class="cta-band" aria-labelledby="cta-title">`,
    `  <div class="container cta-inner">`,
    `    <div class="cta-copy">`,
    `      <p class="eyebrow eyebrow-light">One command</p>`,
    `      <h2 id="cta-title">Check your skill in 60 seconds.</h2>`,
    `      <p class="cta-sub">No sign-up. The static scan is free and runs offline. The A/B test runs on your own agent.</p>`,
    `      <a class="btn btn-paper" href="${href}">Read the quickstart <span aria-hidden="true">→</span></a>`,
    `    </div>`,
    `    <div class="cta-term">`,
    terminal('npx @tanay-bot/skillproof check owner/skill', { comment: 'Full A/B check -> scorecard, JSON and badge URL' }),
    `    </div>`,
    `  </div>`,
    `</section>`,
  ].join('\n');
}

/** Section header with eyebrow + rule. */
export function sectionHead(eyebrow: string, titleHtml: string, deckHtml = ''): string {
  return [
    `<header class="section-head">`,
    `  <p class="eyebrow">${eyebrow}</p>`,
    `  <h2>${titleHtml}</h2>`,
    deckHtml ? `  <p class="section-deck">${deckHtml}</p>` : '',
    `  <div class="ruler" aria-hidden="true"></div>`,
    `</header>`,
  ].join('\n');
}

/** Registration-mark corner spans for key panels. */
export function regMarks(): string {
  return `<span class="reg reg-tl" aria-hidden="true"></span><span class="reg reg-tr" aria-hidden="true"></span><span class="reg reg-bl" aria-hidden="true"></span><span class="reg reg-br" aria-hidden="true"></span>`;
}

export { escapeHtml };
