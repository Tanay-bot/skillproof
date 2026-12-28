/**
 * Skillproof — public library API.
 *
 *   import { fetchSkill, scanSkill, runCheck, scoreResult, buildResult } from '@tanay-bot/skillproof';
 *
 * The CLI (`skillproof check|scan|adapters`) is the main interface; this entry
 * exposes the same modules for scripts, CI jobs and marketplaces.
 */

// Core contracts, constants, errors and helpers
export * from './core/types.js';
export * from './core/config.js';
export * from './core/errors.js';
export * from './core/util.js';
export { PROVIDER_ENV_KEYS, SECRET_ENV_PATTERN, pickEnv, missingEnv, sandboxPath } from './core/env.js';

// Static trust: fetching + scanning
export * from './fetch/index.js';
export * from './scan/index.js';

// Tasks, scoring, reporting and validation
export * from './tasks/index.js';
export * from './score/index.js';
export * from './report/index.js';
export * from './schema/index.js';

// A/B runner, sandboxes and agent adapters
export * from './runner/index.js';
