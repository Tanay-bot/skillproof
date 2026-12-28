/**
 * Base-path helpers for hosting the static site under a subpath, such as a
 * GitHub Pages project site (https://<owner>.github.io/<repo>/).
 *
 * Templates emit root-absolute URLs (/assets/..., /s/...). When
 * SKILLPROOF_SITE_URL has a path, the generator prefixes those URLs with the
 * path after rendering, and rebases stored result links onto the same origin.
 */

/** Returns the path prefix of a site URL without a trailing slash ("" for a root site). */
export function basePathOf(siteUrl: string): string {
  let pathname: string;
  try {
    pathname = new URL(siteUrl).pathname;
  } catch {
    return '';
  }
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' || trimmed === '/' ? '' : trimmed;
}

/**
 * Prefixes root-absolute URL attributes (href, src, data-href, ...) in
 * rendered HTML with the base path. External URLs, protocol-relative URLs,
 * fragments and values that already carry the prefix are left alone.
 */
export function prefixHtmlUrls(html: string, basePath: string): string {
  if (!basePath) return html;
  const re = /(\b(?:href|src|poster|action|formaction|data-href)=")(\/(?!\/)[^"]*)"/g;
  return html.replace(re, (match, attr: string, path: string) => {
    if (path === basePath || path.startsWith(`${basePath}/`)) return match;
    return `${attr}${basePath}${path}"`;
  });
}

/** Prefixes root-absolute url(...) references in CSS with the base path. */
export function prefixCssUrls(css: string, basePath: string): string {
  if (!basePath) return css;
  const re = /url\((['"]?)(\/(?!\/)[^)'"]*)\1\)/g;
  return css.replace(re, (match, quote: string, path: string) => {
    if (path === basePath || path.startsWith(`${basePath}/`)) return match;
    return `url(${quote}${basePath}${path}${quote})`;
  });
}

/** The canonical origin baked into stored result files. */
export const CANONICAL_ORIGIN = 'https://skillproof.dev';

/**
 * Rewrites stored badge and result-page links (CANONICAL_ORIGIN/badge/...,
 * CANONICAL_ORIGIN/s/...) to the site that is being built. Other URLs and
 * text, such as the schema id, are not changed.
 */
export function rebaseResultUrls(text: string, baseUrl: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  if (base === CANONICAL_ORIGIN) return text;
  return text
    .split(`${CANONICAL_ORIGIN}/badge/`)
    .join(`${base}/badge/`)
    .split(`${CANONICAL_ORIGIN}/s/`)
    .join(`${base}/s/`);
}
