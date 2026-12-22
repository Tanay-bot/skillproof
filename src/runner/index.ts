/**
 * Runner public API.
 */
export { runCheck } from './runner.js';
export type { RunCheckOptions } from './runner.js';
export { createSandboxProvider, selectSandboxKind } from './sandbox/index.js';
export { buildTaskPrompt } from './prompt.js';
export { ADAPTERS, getAdapter, listAdapters, adapterIds } from './adapters/index.js';
