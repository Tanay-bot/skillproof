/**
 * Report module: result assembly, terminal scorecard, badge SVG and URLs.
 */
export { buildResult } from './result.js';
export type { BuildResultInput } from './result.js';
export { formatScorecard, wrapText } from './scorecard.js';
export type { ScorecardOptions } from './scorecard.js';
export { renderBadgeSvg, estimateBadgeTextWidth } from './badge.js';
export { badgeMarkdown, badgeSvgPath, badgeUrl, pagePath, pageUrl } from './paths.js';
