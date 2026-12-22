/**
 * Docs: /docs/ and /docs/<slug>/ — renders docs/*.md with frontmatter.
 */
import { escapeHtml } from '../../../src/core/util.js';
import type { DocPage, SiteData } from '../data.js';
import { layout, regMarks, type Chrome } from '../layout.js';

function sideNav(data: SiteData, currentSlug: string | null): string {
  const groups = data.docSections
    .map((group) => {
      const items = group.docs
        .map((doc) => {
          const current = doc.slug === currentSlug;
          return `<li><a href="/docs/${doc.slug}/"${current ? ' class="is-current" aria-current="page"' : ''}>${escapeHtml(doc.title)}</a></li>`;
        })
        .join('');
      return `<div class="docs-nav-group"><p class="docs-nav-title">${escapeHtml(group.name)}</p><ul>${items}</ul></div>`;
    })
    .join('\n');
  return [
    `<nav class="docs-nav" aria-label="Documentation pages">`,
    `  <a class="docs-nav-all" href="/docs/">All docs</a>`,
    groups,
    `</nav>`,
  ].join('\n');
}

export function renderDocsIndex(data: SiteData, chrome: Chrome): string {
  let inner: string;
  if (data.docs.length === 0) {
    inner = [
      `<div class="empty-panel panel">`,
      `  ${regMarks()}`,
      `  <p class="eyebrow eyebrow-tight">Documentation</p>`,
      `  <h2>Docs are on their way.</h2>`,
      `  <p>The guides live in <code>docs/*.md</code> with frontmatter. Add a page and rebuild the site.</p>`,
      `  <a class="btn btn-primary" href="/leaderboard/">See the leaderboard <span aria-hidden="true">→</span></a>`,
      `</div>`,
    ].join('\n');
  } else {
    inner = data.docSections
      .map(
        (group) => [
          `<section class="docs-group" aria-label="${escapeHtml(group.name)}">`,
          `  <h2 class="docs-group-title"><span class="docs-group-rule" aria-hidden="true"></span>${escapeHtml(group.name)}</h2>`,
          `  <div class="docs-cards">`,
          ...group.docs.map(
            (doc) =>
              `    <a class="doc-card" href="/docs/${doc.slug}/"><h3>${escapeHtml(doc.title)} <span class="doc-card-arrow" aria-hidden="true">→</span></h3><p>${escapeHtml(doc.description)}</p></a>`,
          ),
          `  </div>`,
          `</section>`,
        ].join('\n'),
      )
      .join('\n');
  }
  const body = [
    `<header class="page-head">`,
    `  <div class="container">`,
    `    <p class="eyebrow">Documentation</p>`,
    `    <h1 class="page-title">Docs</h1>`,
    `    <p class="page-deck">Everything you need to check a skill in 60 seconds, read a scorecard, add the badge, and understand the statistics behind it.</p>`,
    `  </div>`,
    `  <div class="ruler" aria-hidden="true"></div>`,
    `</header>`,
    `<section class="band band-tight">`,
    `  <div class="container docs-index">`,
    inner,
    `  </div>`,
    `</section>`,
  ].join('\n');

  return layout(
    {
      title: 'Docs — Guides for checking skills and wearing the badge',
      description: 'Skillproof documentation: quickstart, the A/B method in plain words, per-platform guides, scoring and statistics, scan rules and the result format.',
      path: '/docs/',
      bodyClass: 'page-docs',
    },
    body,
    chrome,
  );
}

export function renderDocPage(doc: DocPage, data: SiteData, chrome: Chrome): string {
  const ordered = data.docs;
  const idx = ordered.findIndex((d) => d.slug === doc.slug);
  const prev = idx > 0 ? ordered[idx - 1] : null;
  const next = idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : null;
  const toc =
    doc.toc.length >= 2
      ? [
          `<aside class="docs-toc" aria-label="On this page">`,
          `  <p class="docs-toc-title">On this page</p>`,
          `  <ul>`,
          ...doc.toc.map((t) => `    <li class="toc-${t.level}"><a href="#${t.id}">${escapeHtml(t.text)}</a></li>`),
          `  </ul>`,
          `</aside>`,
        ].join('\n')
      : '';

  const body = [
    `<div class="container docs-shell">`,
    `  <aside class="docs-side" aria-label="Documentation">`,
    sideNav(data, doc.slug),
    `  </aside>`,
    `  <article class="docs-article">`,
    `    <details class="docs-drawer">`,
    `      <summary>Docs menu</summary>`,
    sideNav(data, doc.slug),
    `    </details>`,
    `    <header class="docs-head">`,
    `      <p class="eyebrow">${escapeHtml(doc.section)}</p>`,
    `      <h1>${escapeHtml(doc.title)}</h1>`,
    doc.description ? `      <p class="docs-desc">${escapeHtml(doc.description)}</p>` : '',
    `    </header>`,
    `    <div class="md">`,
    doc.html,
    `    </div>`,
    `    <footer class="docs-foot">`,
    `      <a class="text-link" href="${escapeHtml(chrome.repoUrl)}/blob/main/docs/${escapeHtml(doc.file)}" rel="noopener">Edit this page on GitHub <span aria-hidden="true">↗</span></a>`,
    prev || next
      ? `      <nav class="docs-prevnext" aria-label="Documentation pages">${
          prev
            ? `<a class="prevnext prev" href="/docs/${prev.slug}/"><span class="prevnext-k">← Previous</span><span class="prevnext-t">${escapeHtml(prev.title)}</span></a>`
            : '<span></span>'
        }${
          next
            ? `<a class="prevnext next" href="/docs/${next.slug}/"><span class="prevnext-k">Next →</span><span class="prevnext-t">${escapeHtml(next.title)}</span></a>`
            : ''
        }</nav>`
      : '',
    `    </footer>`,
    `  </article>`,
    toc,
    `</div>`,
  ]
    .filter(Boolean)
    .join('\n');

  return layout(
    {
      title: `${doc.title} — Docs`,
      description: doc.description || `Skillproof documentation: ${doc.title}.`,
      path: `/docs/${doc.slug}/`,
      bodyClass: 'page-docs page-doc',
    },
    body,
    chrome,
  );
}
