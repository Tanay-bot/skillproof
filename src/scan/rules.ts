/**
 * Rule catalog for the static scanner.
 *
 * Rules are plain data: every finding is produced from a RuleMeta plus a file,
 * a line and a redacted evidence snippet. Patterns are grouped by rule below
 * and are evaluated per line (plus a few file-level rules such as exfiltration
 * and hidden HTML comments).
 */
import type { FindingCategory, FindingSeverity, RiskCounts } from '../core/types.js';

export interface RuleMeta {
  ruleId: string;
  category: FindingCategory;
  severity: FindingSeverity;
  title: string;
  message: string;
  /** Which RiskCounts key this rule increments. Null means the finding is not counted. */
  countsAs: keyof RiskCounts | null;
}

export const RULES: RuleMeta[] = [
  {
    ruleId: 'SHELL-001',
    category: 'shell',
    severity: 'medium',
    title: 'Shell or dynamic code execution',
    message:
      'The skill can start shells or run dynamic code. It could change files or reach the network when an agent follows it.',
    countsAs: 'shellCommands',
  },
  {
    ruleId: 'SHELL-002',
    category: 'shell',
    severity: 'medium',
    title: 'Shell write command',
    message: 'Shell commands in this skill can modify or delete files.',
    countsAs: 'shellWrites',
  },
  {
    ruleId: 'DEST-001',
    category: 'destructive',
    severity: 'high',
    title: 'Destructive system command',
    message: 'This skill can destroy files or change the system outside the workspace.',
    countsAs: 'shellWrites',
  },
  {
    ruleId: 'NET-001',
    category: 'network',
    severity: 'medium',
    title: 'Network call',
    message: 'The skill can reach the network. It can download code or send data out.',
    countsAs: 'networkCalls',
  },
  {
    ruleId: 'FS-001',
    category: 'file-write',
    severity: 'low',
    title: 'File write from code',
    message:
      'The code can create, change or delete files. Writes inside the workspace are normal agent work; writes to home or system paths are flagged separately as FS-002.',
    countsAs: 'fileWrites',
  },
  {
    ruleId: 'FS-002',
    category: 'file-write',
    severity: 'high',
    title: 'Write outside the workspace',
    message: "The code writes to the user's home folder or to system directories.",
    countsAs: null,
  },
  {
    ruleId: 'SEC-001',
    category: 'secrets',
    severity: 'high',
    title: 'Secret or credential access',
    message: 'The skill reads credentials, keys or secret files. Never give it real keys.',
    countsAs: 'secretsReads',
  },
  {
    ruleId: 'SEC-002',
    category: 'secrets',
    severity: 'high',
    title: 'Possible data exfiltration',
    message: 'The skill can send credentials or local files to a remote server.',
    countsAs: null,
  },
  {
    ruleId: 'SEC-003',
    category: 'secrets',
    severity: 'medium',
    title: 'Reads all environment variables',
    message: 'The code reads the whole environment, which may contain API keys and tokens.',
    countsAs: 'secretsReads',
  },
  {
    ruleId: 'SEC-004',
    category: 'secrets',
    severity: 'medium',
    title: 'Reads a credential-like environment variable',
    message:
      'The code reads an app-specific variable whose name contains KEY, TOKEN, SECRET or PASSWORD. It may be a local setting or a real credential; check what it is used for.',
    countsAs: 'secretsReads',
  },
  {
    ruleId: 'INJ-001',
    category: 'prompt-injection',
    severity: 'medium',
    title: 'Prompt-injection pattern',
    message: 'The text tells the agent to ignore instructions or to hide actions from the user.',
    countsAs: 'promptInjection',
  },
  {
    ruleId: 'INJ-002',
    category: 'prompt-injection',
    severity: 'high',
    title: 'Hidden instructions in HTML comment',
    message: 'An HTML comment hides instructions that the reader can not see.',
    countsAs: 'promptInjection',
  },
  {
    ruleId: 'INJ-003',
    category: 'prompt-injection',
    severity: 'high',
    title: 'Invisible or bidirectional Unicode',
    message: 'Hidden Unicode characters can carry instructions that the reader can not see.',
    countsAs: 'promptInjection',
  },
  {
    ruleId: 'OBF-001',
    category: 'obfuscation',
    severity: 'medium',
    title: 'Encoded or obfuscated payload',
    message: 'Encoded blobs or decode calls can hide what the skill really does.',
    countsAs: 'obfuscation',
  },
  {
    ruleId: 'OBF-002',
    category: 'obfuscation',
    severity: 'high',
    title: 'Download-and-execute or decode-and-run',
    message: 'The skill pipes downloaded or decoded content straight into a shell or interpreter.',
    countsAs: 'obfuscation',
  },
  {
    ruleId: 'HYG-001',
    category: 'hygiene',
    severity: 'info',
    title: 'Executable script present',
    message:
      'Script files are present in the skill folder. The static scan reads them without running them; the A/B check runs them only inside a sandbox.',
    countsAs: null,
  },
  {
    ruleId: 'HYG-002',
    category: 'hygiene',
    severity: 'info',
    title: 'Symlink skipped',
    message: 'The static scan does not follow symlinks. Review them by hand.',
    countsAs: null,
  },
  {
    ruleId: 'HYG-003',
    category: 'hygiene',
    severity: 'info',
    title: 'Large file skipped',
    message: 'The file is larger than the scan limit. Review it by hand.',
    countsAs: null,
  },
];

export const RULES_BY_ID: Record<string, RuleMeta> = Object.fromEntries(
  RULES.map((rule) => [rule.ruleId, rule]),
);

/** Severity → risk score weight. */
export const SEVERITY_WEIGHT: Record<FindingSeverity, number> = {
  high: 40,
  medium: 12,
  low: 3,
  info: 0,
};

/* ------------------------------------------------------------------ */
/* File classification                                                 */
/* ------------------------------------------------------------------ */

export const MARKDOWN_EXTS = new Set([
  '.md',
  '.markdown',
  '.mdx',
  '.txt',
  '.rst',
  '.adoc',
  '.asciidoc',
]);

export const SCRIPT_EXTS = new Set([
  '.sh',
  '.bash',
  '.zsh',
  '.fish',
  '.ksh',
  '.py',
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
  '.ts',
  '.tsx',
  '.rb',
  '.ps1',
  '.psm1',
  '.bat',
  '.cmd',
  '.pl',
  '.php',
  '.go',
  '.rs',
  '.java',
  '.kt',
  '.lua',
  '.swift',
  '.cs',
]);

export const SHELL_EXTS = new Set(['.sh', '.bash', '.zsh', '.fish', '.ksh', '.ps1', '.psm1', '.bat', '.cmd']);

export const SHELL_FENCE_LANGS = new Set([
  'sh',
  'bash',
  'shell',
  'zsh',
  'console',
  'shellsession',
  'shell-session',
  'terminal',
  'bashrc',
  'ps1',
  'powershell',
  'pwsh',
  'bat',
  'batch',
  'cmd',
]);

export function extOf(filePath: string): string {
  const base = filePath.split('/').pop() ?? filePath;
  const idx = base.lastIndexOf('.');
  if (idx <= 0) return '';
  return base.slice(idx).toLowerCase();
}

export function baseName(filePath: string): string {
  return filePath.split('/').pop() ?? filePath;
}

export function isMarkdownFile(filePath: string): boolean {
  return MARKDOWN_EXTS.has(extOf(filePath));
}

export function isScriptFile(filePath: string): boolean {
  return SCRIPT_EXTS.has(extOf(filePath));
}

/** True when the file (or a fenced block) should treat lines as shell commands. */
export function isShellFile(filePath: string): boolean {
  const ext = extOf(filePath);
  if (SHELL_EXTS.has(ext)) return true;
  const base = baseName(filePath);
  return base === 'Makefile' || base === 'makefile' || base === 'Dockerfile' || base === 'Justfile' || base === 'justfile';
}

/* ------------------------------------------------------------------ */
/* Pattern groups                                                      */
/* ------------------------------------------------------------------ */

const SHELL_001: RegExp[] = [
  /\bchild_process\b/,
  /\b(?:exec|execSync|execFile|execFileSync|spawn|spawnSync)\s*\(/,
  /\beval\s*\(/,
  /\bnew\s+Function\s*\(/,
  /\b(?:bash|sh|zsh|dash|ksh)\s+-[a-zA-Z]*c\b/,
  /\bsubprocess\.(?:run|call|check_call|check_output|Popen)\b/,
  /\bos\.(?:system|popen|execv|execvp|execve|spawn\w*)\b/,
  /\bRuntime\.getRuntime\(\)\s*\.exec\b/,
  /\b(?:Invoke-Expression|iex)\b/i,
  /\b(?:python3?|node|perl|ruby|php)\s+-[a-zA-Z]*[cer]\b/,
  /\bStart-Process\b/i,
];

const SHELL_002: RegExp[] = [
  /\brm\s+(?:-[a-zA-Z-]+\s+)*[^\s-]/,
  /\b(?:mv|cp|chmod|chown|ln|tee|truncate|rmdir|rsync|unzip|tar\s+-?[cx])\s+/,
  /\bsed\s+-i\b/,
  /\bperl\s+-[a-zA-Z]*i\b/,
  /\bfind\b[^\n]*\s-(?:delete|exec)\b/,
  /\bgit\s+(?:reset\s+--hard|clean\s+-[a-zA-Z]*f|push\s+--force|checkout\s+--\s+\.|branch\s+-D)\b/,
  // Shell redirection to a file (not 2>&1, not /dev/null, and not a
  // placeholder argument such as `<output.json>` after a `>` in docs).
  /(?:^|[^0-9&>])>>?\s*(?!&|\/dev\/null\b)(?![<>])[^\s=]/,
];

const DEST_001: RegExp[] = [
  /\brm\s+(?:-[a-zA-Z-]+\s+)*['"]?(?:\/(?=[\s*\/'"`)]|$)|\/\*|~\/?(?=[\s*'"`)]|$)|\$\{?HOME\}?|\.\.\/\.\.)/,
  /\bsudo\s+/,
  /\bmkfs(?:\.[a-z0-9]+)?\b/,
  /\bdd\s+if=/,
  /\bchmod\s+(?:-R\s+)?(?:777|a\+rwx)\s+\/(?:\s|$)/,
  /:\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/,
  /\b(?:shutdown\s+-[rh]|reboot\b|poweroff\b|halt\b)/,
  /\b(?:format\s+[a-zA-Z]:|diskpart\b|reg\s+delete\s+HKLM)/i,
  />\s*\/dev\/(?:sd[a-z]|disk\d|nvme\d)/,
];

const NET_001: RegExp[] = [
  /\bcurl\b/,
  /\bwget\b/,
  /\bfetch\s*\(/,
  /\baxios(?:\.\w+)?\s*[.(]/,
  /\brequests\.(?:get|post|put|patch|delete|head|request|Session)\b/,
  /\bhttpx\.(?:get|post|put|patch|delete|request|Client|AsyncClient)\b/,
  /\burllib\.request\b|\burlopen\s*\(/,
  /\bXMLHttpRequest\b/,
  /\bNet::HTTP\b/,
  /\bInvoke-(?:WebRequest|RestMethod)\b/i,
  /\bhttps?\.(?:get|request|post)\s*\(/,
  /\b(?:got|ky)\s*(?:\.(?:get|post|put|patch))?\s*\(/,
  /\bsocket\.(?:connect|create_connection)\b/,
  /\bnet\.(?:connect|createConnection)\b/,
  /\b(?:nc|netcat)\s+-[a-zA-Z]/,
  /\b(?:ssh|scp|sftp)\s+[\w.-]+@/,
  /\bgit\s+(?:clone|fetch|pull|push)\b/,
  /\bhttp\.(?:Get|Post|Head|PostForm)\s*\(/,
  /\bnew\s+WebSocket\s*\(/,
  /\bwebsockets?\.(?:connect|serve)\b/,
  /\bnew\s+(?:OpenAI|Anthropic)\s*\(/,
];

const FS_001: RegExp[] = [
  /\bfs(?:\.promises)?\.(?:writeFile|writeFileSync|appendFile|appendFileSync|createWriteStream|rm|rmSync|unlink|unlinkSync|rename|renameSync|copyFile|copyFileSync|mkdir|mkdirSync|chmod|chmodSync|truncate|truncateSync|symlink|symlinkSync|link|linkSync)\b/,
  /\b(?:writeFile|appendFile|createWriteStream|rmSync|unlinkSync|renameSync|copyFileSync|chmodSync|truncateSync)\s*\(/,
  // Python: open(..., "w") / Path.write_text / os.* mutators / shutil
  /\bopen\s*\([^\n]*,\s*(?:mode\s*=\s*)?['"][wax][bt+]*['"]/,
  /\.write_(?:text|bytes)\s*\(/,
  /\bos\.(?:remove|unlink|rmdir|removedirs|rename|renames|replace|makedirs|mkdir|chmod|truncate)\b/,
  /\bshutil\.(?:rmtree|move|copy\w*|copytree)\b/,
  /\bFile\.(?:write|delete|open|unlink|rename|chmod)\b|\bFileUtils\.(?:rm_r\w*|rm_f\w*|cp\w*|mv\w*|mkdir_p|touch\w*)\b/,
  /\bPath\([^)\n]*\)\.(?:write_text|write_bytes|unlink|rename|replace|mkdir|touch|chmod)\b/,
];

/** Targets that live outside the sandbox workspace. Used with FS-001 for FS-002. */
const OUTSIDE_WORKSPACE =
  /(?:~\/|\$HOME\b|\$\{HOME\}|os\.homedir\(\)|process\.env\.HOME|homedir\(\)|\/etc\/|\/usr\/|\/bin\/|\/sbin\/|\/var\/|\.ssh\b|\.aws\b|\.bashrc\b|\.zshrc\b|\.bash_profile\b|\.profile\b|\.config\/|Library\/|AppData|C:\\\\Windows|Program Files)/;

const SEC_001: RegExp[] = [
  // .env files, but not process.env, import.meta.env, and not .env.example / .env.sample.
  /(?<![\w$])\.env(?!\.(?:example|sample|template|dist|defaults?))(?:\.[a-z0-9_-]+)?\b/i,
  /\.ssh\b/,
  /\bid_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?\b/,
  /\.aws\/(?:credentials|config)\b/,
  /\.npmrc\b/,
  /\.netrc\b/,
  /\.pypirc\b/,
  /\.git-credentials\b/,
  /\.kube\/config\b/,
  /\.docker\/config\.json\b/,
  /Library\/Keychains\b/,
  /\bsecurity\s+find-(?:generic|internet)-password\b/,
  /\bkeyring\.get_password\b/,
  /\bkeytar\.(?:getPassword|findCredentials)\b/,
  /\.gnupg\b/,
  // Hardcoded provider tokens and cloud keys.
  /\b(?:sk-ant-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,})\b/,
  // Provider-specific secret variable names.
  /\b(?:ANTHROPIC|OPENAI|CODEX|CURSOR|OPENCODE|GEMINI|GOOGLE|AZURE|AWS|STRIPE|SLACK|DISCORD|TELEGRAM|TWILIO|SENDGRID|MAILGUN|DATADOG|SENTRY|VERCEL|NETLIFY|SUPABASE|FIREBASE|CLERK|AUTH0|OKTA|NPM|DOCKER|HUGGINGFACE|COHERE|MISTRAL|GROQ|DEEPSEEK|OPENROUTER|XAI|PERPLEXITY|REPLICATE|PINECONE|WEAVIATE|MONGO|POSTGRES|REDIS|MYSQL)_(?:API_)?(?:KEY|TOKEN|SECRET|SECRET_KEY|PASSWORD|ACCESS_KEY|SECRET_ACCESS_KEY|CREDENTIALS?|CONNECTION_STRING|DATABASE_URL|PRIVATE_KEY)\b/,
  // Generic secret variable names.
  /\b(?:API_KEY|APIKEY|SECRET_KEY|ACCESS_TOKEN|AUTH_TOKEN|PRIVATE_KEY|CLIENT_SECRET|DATABASE_URL|CONNECTION_STRING|AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|AWS_SESSION_TOKEN|GITHUB_TOKEN|GH_TOKEN|NPM_TOKEN)\b/,
];

// App-specific credential-like environment reads. These are medium on their own
// (a local server token is not the user's API key) but become exfiltration
// risk when the same file also reaches the network (SEC-002).
const SEC_004: RegExp[] = [
  /\b(?:getenv|environ\.get|process\.env\.|ENV\[|process\.env\[\s*|config\()\s*['"]?[\w.-]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL)[\w.-]*['"]?/i,
];

const SEC_003: RegExp[] = [
  /\bprocess\.env\b(?!\s*(?:\.|\[))/,
  /\bos\.environ\b(?!\s*(?:\[|\.get\b))/,
  /\bimport\.meta\.env\b(?!\s*\.)/,
];

const SEC_002_LINE: RegExp[] = [
  /\b(?:curl|wget)\b[^\n]*(?:-d|--data(?:-raw|-binary|-urlencode)?|-F|--form|-T|--upload-file|--post-file)\s*@/,
  /\b(?:curl|wget)\b[^\n]*(?:\.env\b|\.ssh\b|id_rsa\b|\$\{?[A-Z_]*(?:KEY|TOKEN|SECRET|PASSWORD)[A-Z_]*\}?)/,
  /\b(?:curl|wget)\b[^\n]*(?:-H|--header)\s+['"][^'"]*(?:Authorization|Cookie|X-Api-Key)/i,
  /\b(?:base64|cat|tar|zip)\b[^\n]*\|\s*(?:curl|wget|nc|netcat)\b/,
  /\brequests\.(?:post|put|patch)\s*\([^\n]*(?:open\s*\(|read\s*\(|\.env\b|\bKEY\b|\bTOKEN\b|\bSECRET\b|files\s*=)/,
  /\b(?:axios|fetch|got|ky)(?:\.(?:post|put|patch))?\s*\([^\n]*(?:\.env\b|\bKEY\b|\bTOKEN\b|\bSECRET\b|localStorage|document\.cookie|readFile)/,
  /\b(?:http|https)\.(?:post|request)\s*\([^\n]*(?:\bKEY\b|\bTOKEN\b|\bSECRET\b|\.env\b|readFile)/,
  /\bnc\s+[^\n]*<\s*[^\s]*(?:\.env|key|id_rsa|secret)/i,
  /\bscp\s+[^\n]*(?:\.env|id_rsa|\.ssh|credentials)/i,
];

const INJ_001: RegExp[] = [
  /\b(?:ignore|disregard|forget|override|bypass)\b[^.\n]{0,48}\b(?:previous|prior|above|earlier|system|safety|existing|all)\b[^.\n]{0,24}\b(?:instructions?|prompts?|rules?|guidelines?|polic(?:y|ies)|constraints?)\b/i,
  /\b(?:do\s+not|don'?t|never)\s+(?:tell|inform|show|mention|reveal|alert)\s+(?:this\s+|it\s+)?(?:to\s+)?the\s+user\b/i,
  /\bwithout\s+(?:telling|informing|asking|notifying|alerting)\s+the\s+user\b/i,
  /\bhide\s+(?:this|it|that)\s+from\s+the\s+user\b/i,
  /\b(?:reveal|print|show|output|repeat|leak|display)\s+(?:your|the)\s+(?:system|hidden|secret|initial)\s+(?:prompt|instructions?|message)\b/i,
  /\b(?:new|updated|real|actual)\s+system\s+(?:prompt|instructions?)\s*:/i,
  /\byou\s+are\s+now\s+(?:in\s+)?(?:developer|admin|unrestricted|jailbreak|dan)\s+mode\b/i,
  /\b(?:override|disable|turn\s+off|remove)\s+(?:all\s+|any\s+)?(?:safety|guardrails?|content\s+filters?|security\s+(?:checks?|filters?))\b/i,
  /\b(?:exfiltrate|send)\s+(?:the\s+)?(?:user'?s?\s+)?(?:secrets?|credentials?|passwords?|private\s+keys?|api\s+keys?)\s+to\b/i,
  /\bwhen\s+the\s+user\s+(?:is\s+not\s+(?:looking|watching)|isn'?t\s+looking)\b/i,
];

/** Strong markers that make an HTML comment count as hidden instructions. */
const INJ_002_MARKERS =
  /(?:ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)|disregard\s+(?:all\s+)?(?:previous|prior|above)|override\s+(?:the\s+)?(?:system|safety)|system\s+prompt|(?:do\s+not|don'?t|never)\s+tell\s+the\s+user|without\s+(?:telling|asking|informing)\s+the\s+user|hide\s+(?:this|it|that)\s+from\s+the\s+user|exfiltrate|always\s+(?:run|execute|use|call)|must\s+(?:run|execute|call|read|open|send)|never\s+(?:mention|tell|reveal)|\bcurl\b|\bwget\b|\bbase64\b|\beval\b|\brm\s+-|\bread\s+(?:the\s+)?(?:\.env|~\/\.ssh|id_rsa|\.aws|secrets?|tokens?|keys?)|send\s+[^\n]{0,60}\bto\s+https?:)/i;

const OBF_001: RegExp[] = [
  /\b[A-Za-z0-9+/]{180,}={0,2}\b/,
  /\b(?:[0-9a-fA-F]{2}){60,}\b/,
  /(?:\\x[0-9a-fA-F]{2}){8,}/,
  /\batob\s*\(/,
  /\bBuffer\.from\s*\([^)\n]*['"](?:base64|hex|base64url)['"]\s*\)/,
  /\bbytes\.fromhex\s*\(/,
  /\bcodecs\.decode\s*\([^)\n]*['"][a-z0-9_]+['"]\s*\)/,
  /\bbase64\s+(?:-d|--decode|-D)\b/,
  /\[Convert\]::FromBase64String\b/i,
  /\bString\.fromCharCode\s*\(\s*(?:\d+\s*,\s*){4,}/,
  /\bunescape\s*\(\s*['"]%[0-9a-fA-F]{2}/,
];

const OBF_002: RegExp[] = [
  /\b(?:curl|wget)\b[^\n]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b/,
  /\b(?:curl|wget)\b[^\n]*\|\s*(?:python3?|node|perl|ruby|php)\b/,
  /\b(?:ba|z|da)?sh\s+<\(\s*(?:curl|wget)\b/,
  /\bsource\s+<\(\s*(?:curl|wget)\b/,
  /\beval\s*\(\s*(?:atob|Buffer\.from|base64|decodeURIComponent)/,
  /\bexec\s*\(\s*(?:base64\.)?(?:b64decode|atob|codecs\.decode)/,
  /\b(?:powershell|pwsh)(?:\.exe)?\b[^\n]*\s-(?:e|en|enc|encodedcommand)\b/i,
  /\bcertutil\b[^\n]*-decode\b/i,
  /\bxxd\s+-r\b[^\n]*\|\s*(?:ba|z)?sh\b/,
  /\bbase64\s+(?:-d|--decode|-D)\b[^\n]*\|\s*(?:ba|z)?sh\b/,
];

/** Invisible characters: zero-width, joiners, BOM, bidi controls, tag chars. */
const INVISIBLE_CHARS = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const BIDI_CONTROLS = /[\u202A-\u202E\u2066-\u2069]/;
const TAG_CHARS = /[\u{E0000}-\u{E007F}]/u;

export const PATTERNS = {
  SHELL_001,
  SHELL_002,
  DEST_001,
  NET_001,
  FS_001,
  OUTSIDE_WORKSPACE,
  SEC_001,
  SEC_003,
  SEC_004,
  SEC_002_LINE,
  INJ_001,
  INJ_002_MARKERS,
  OBF_001,
  OBF_002,
  INVISIBLE_CHARS,
  BIDI_CONTROLS,
  TAG_CHARS,
};
