/**
 * Public URL and path helpers for badges and result pages.
 */
import { siteUrl } from '../core/config.js';
import { parseId } from '../core/util.js';
import type { ResultDocument } from '../core/types.js';

function normalizeBase(baseUrl?: string): string {
  const raw = baseUrl?.trim() || siteUrl();
  return raw.replace(/\/+$/, '');
}

/** Site-relative path of the badge SVG: `badge/<owner>/<slug>.svg`. */
export function badgeSvgPath(id: string): string {
  const { owner, slug } = parseId(id);
  return `badge/${owner}/${slug}.svg`;
}

/** Site-relative folder of the result page: `s/<owner>/<slug>/`. */
export function pagePath(id: string): string {
  const { owner, slug } = parseId(id);
  return `s/${owner}/${slug}/`;
}

/** Absolute badge SVG URL without a trailing slash. */
export function badgeUrl(id: string, baseUrl?: string): string {
  return `${normalizeBase(baseUrl)}/${badgeSvgPath(id)}`;
}

/** Absolute result page URL without a trailing slash. */
export function pageUrl(id: string, baseUrl?: string): string {
  const { owner, slug } = parseId(id);
  return `${normalizeBase(baseUrl)}/s/${owner}/${slug}`;
}

/** Markdown an author pastes into a README to wear the badge. */
export function badgeMarkdown(result: ResultDocument): string {
  const alt = `Skillproof badge: ${result.score.grade}`;
  return `[![${alt}](${result.badges.svg})](${result.badges.page})`;
}
