/**
 * Skillproof scoring and statistics (public API).
 */
export { Z_95, qnorm, zForLevel, wilsonInterval, newcombeDifference } from './stats.js';
export {
  verdictLabel,
  verdictFor,
  summarizeSide,
  computeImpact,
  computeCost,
  gradeFor,
  gradeColor,
  scoreSkill,
  scoreResult,
} from './score.js';
export type { AdviceInput } from './advice.js';
