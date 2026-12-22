/**
 * Shared constants. Keep this file free of imports.
 */
import { SITE_URL } from './types.js';

/** Public origin used in badges, result pages and JSON. Override with SKILLPROOF_SITE_URL. */
export function siteUrl(): string {
  const fromEnv = process.env.SKILLPROOF_SITE_URL;
  return (fromEnv && fromEnv.trim()) || SITE_URL;
}

/** GitHub repo of the project. */
export const REPO_URL = 'https://github.com/skillproof/skillproof';

/** Limits that keep result files and terminals readable. */
export const LOG_LIMIT = 4000;
export const MAX_SCAN_FILE_BYTES = 512 * 1024;

/** Default number of runs per side for a quick check. */
export const DEFAULT_RUNS_PER_SIDE = 3;

/** Score caps, locked by docs/CONTRACTS.md. */
export const CAPS = {
  cheatDetected: 0,
  harmsAgent: 20,
  noClearEffect: 54,
  highRisk: 49,
  mediumRisk: 79,
} as const;
