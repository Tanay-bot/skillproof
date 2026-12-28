/**
 * 404 page.
 */
import { layout, regMarks, terminal, type Chrome } from '../layout.js';

export function renderNotFound(chrome: Chrome): string {
  const body = [
    `<section class="band notfound-band">`,
    `  <div class="container notfound">`,
    `    <div class="notfound-main">`,
    `      <p class="eyebrow">404 — Not found</p>`,
    `      <h1 class="notfound-title">This page <em>failed the check.</em></h1>`,
    `      <p class="page-deck">The address does not match a result, a doc page or a route. The leaderboard is a good place to start again.</p>`,
    `      <div class="hero-actions">`,
    `        <a class="btn btn-primary" href="/leaderboard/">Open the leaderboard <span aria-hidden="true">→</span></a>`,
    `        <a class="btn btn-ghost" href="/">Back to home</a>`,
    `      </div>`,
    `      <p class="notfound-links"><a class="text-link" href="/docs/">Docs</a> <a class="text-link" href="/method/">Method</a> <a class="text-link" href="/docs/quickstart/">Quickstart</a></p>`,
    `    </div>`,
    `    <div class="notfound-term">`,
    `      <div class="panel notfound-card">`,
    `        ${regMarks()}`,
    `        <p class="eyebrow eyebrow-tight">Try this instead</p>`,
    terminal('npx @tanay-bot/skillproof check owner/skill', { comment: 'If the skill exists, this prints its scorecard and badge URL' }),
    `      </div>`,
    `    </div>`,
    `  </div>`,
    `</section>`,
  ].join('\n');

  return layout(
    {
      title: 'Page not found — 404',
      description: 'This page does not exist. Open the Skillproof leaderboard, docs or home page.',
      path: '/404.html',
      noindex: true,
      bodyClass: 'page-404',
    },
    body,
    chrome,
  );
}
