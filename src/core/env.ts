/**
 * Environment helpers shared by adapters and the sandbox.
 */

/** Host variables that may carry model API keys. Adapters forward only what they need. */
export const PROVIDER_ENV_KEYS = [
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'CODEX_API_KEY',
  'CURSOR_API_KEY',
  'OPENCODE_API_KEY',
  'GEMINI_API_KEY',
  'OPENROUTER_API_KEY',
  'XAI_API_KEY',
  'MISTRAL_API_KEY',
  'GROQ_API_KEY',
  'DEEPSEEK_API_KEY',
  'OLLAMA_HOST',
] as const;

/** Variables that must never leak into a sandboxed setup or check command. */
export const SECRET_ENV_PATTERN = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|AUTH|COOKIE|SESSION)/i;

/** Copy selected keys from a source env, skipping empty values. */
export function pickEnv(source: NodeJS.ProcessEnv, keys: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of keys) {
    const v = source[key];
    if (typeof v === 'string' && v.length > 0) out[key] = v;
  }
  return out;
}

/** Names of keys from `keys` that are missing or empty in `source`. */
export function missingEnv(source: NodeJS.ProcessEnv, keys: readonly string[]): string[] {
  return keys.filter((key) => !source[key] || String(source[key]).trim() === '');
}

/** Default PATH that keeps node, git, python and the CLIs reachable inside the local sandbox. */
export function sandboxPath(env: NodeJS.ProcessEnv = process.env): string {
  const parts: string[] = [];
  const nodeDir = process.execPath ? process.execPath.replace(/\/node$/, '') : '';
  if (nodeDir) parts.push(nodeDir);
  for (const p of [
    '/opt/homebrew/bin',
    '/usr/local/bin',
    '/usr/bin',
    '/bin',
    '/usr/sbin',
    '/sbin',
  ]) {
    parts.push(p);
  }
  if (env.PATH) {
    for (const p of env.PATH.split(':')) {
      if (p && !parts.includes(p)) parts.push(p);
    }
  }
  return parts.join(':');
}
