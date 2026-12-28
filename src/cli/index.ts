#!/usr/bin/env node
/**
 * Skillproof CLI entry point.
 *
 *   skillproof check owner/skill   fetch + scan + A/B test + scorecard
 *   skillproof scan ./my-skill     offline static scan
 *   skillproof adapters            which agents work on this machine
 */
import { realpathSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Command, CommanderError } from 'commander';
import { SkillproofError } from '../core/errors.js';
import { SITE_URL } from '../core/types.js';
import { executeAdapters, type AdaptersRawOptions } from './commands/adapters.js';
import { executeCheck, type CheckRawOptions } from './commands/check.js';
import { executeScan, type ScanRawOptions } from './commands/scan.js';
import { colorEnabled, colorsFor, defaultIo, type Runtime } from './ui.js';

function readVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version?: string };
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function prepare(cmd: Command, runtime: Runtime, onCommanderError: (text: string) => void): Command {
  cmd.exitOverride();
  cmd.showHelpAfterError(false);
  cmd.configureOutput({
    writeOut: (str) => runtime.io.stdout(str),
    writeErr: (str) => runtime.io.stderr(str),
    outputError: (str) => onCommanderError(str),
  });
  return cmd;
}

/** Builds the commander program. Exported so tests can inspect help and options. */
export function buildProgram(runtime: Runtime, onCommanderError: (text: string) => void = () => undefined): Command {
  const program = prepare(new Command(), runtime, onCommanderError);
  program
    .name('skillproof')
    .description('A test suite and trust badge for AI agent skills.')
    .version(readVersion(), '-V, --version', 'Print the version number')
    .option('--no-color', 'Disable color output')
    .addHelpText(
      'after',
      `
Commands:
  check <locator>   A/B test a skill and print a scorecard (or JSON, or a badge)
  scan <locator>    Offline static risk scan (no model calls, no API key)
  adapters          Show which agent adapters can run on this machine

Locators:
  owner/repo                    GitHub repository that is one skill
  owner/repo/sub/path           Skill folder inside a repository
  ./my-skill                    Local folder with a SKILL.md file

Examples:
  $ skillproof check anthropics/skills/skills/pdf
  $ skillproof check ./my-skill --runs 10 --badge
  $ skillproof scan ./my-skill --json
  $ skillproof check ./my-skill --adapter scripted --runs 3 --out result.json
  $ skillproof check ./my-skill --adapter codex --category testing --runs 10

Docs: ${SITE_URL}/docs/quickstart/
`,
    );

  /* ---------------------------------------------------------------- */
  /* check                                                             */
  /* ---------------------------------------------------------------- */
  const check = prepare(program.command('check'), runtime, onCommanderError);
  check
    .description('Run an A/B test on the agent and print a scorecard, JSON or badge links')
    .argument('[locator]', 'GitHub skill (owner/repo[/path]) or local folder (./my-skill)')
    .option('--adapter <id>', 'Agent adapter: claude-code, codex, cursor, opencode, scripted', 'claude-code')
    .option('--model <model>', 'Model passed to the adapter ("default" lets the agent CLI choose)')
    .option('--runs <n>', 'Runs per side per task, 1-50 (default: 3)', '3')
    .option('--category <name>', 'Task category: coding, testing, docs, git, review (default: detected from the skill)')
    .option('--tasks <ids>', 'Comma separated task ids, or "all"')
    .option('--sandbox <kind>', 'Sandbox: auto, docker or local (default: auto)', 'auto')
    .option('--json', 'Print only the result JSON to stdout')
    .option('--badge', 'Print the badge URL, page URL and README markdown')
    .option('--out <file>', 'Write the result JSON to a file')
    .option('--ref <ref>', 'Git ref for GitHub skills (branch, tag or commit)')
    .option('--path <subpath>', 'Skill folder inside a GitHub repository')
    .option('--keep', 'Keep downloaded files after the check')
    .option('--no-color', 'Disable color output')
    .option('--verbose', 'Show per-run progress and raw summary on stderr')
    .addHelpText(
      'after',
      `
How it works:
  Each task runs once without the skill and once with the skill, N times per side,
  in a fresh sandbox. Success comes from the task's own check script. The report
  shows Impact (with a 95% interval), Cost (tokens, steps, seconds) and Risk.

Examples:
  $ skillproof check anthropics/skills/skills/pdf
  $ skillproof check ./my-skill --runs 10 --badge
  $ skillproof check ./my-skill --adapter scripted --tasks implement-slugify-001 --runs 1
  $ skillproof check anthropics/skills/skills/pdf --json --out result.json --badge

Exit codes: 0 ok, 1 check or environment error, 2 bad usage.
`,
    )
    .action(async (locator: string | undefined, raw: CheckRawOptions) => {
      await executeCheck(locator ?? '', raw, { ...runtime, globalColor: program.opts().color as boolean | undefined });
    });

  /* ---------------------------------------------------------------- */
  /* scan                                                              */
  /* ---------------------------------------------------------------- */
  const scan = prepare(program.command('scan'), runtime, onCommanderError);
  scan
    .description('Static risk scan of a skill (offline, read-only, no model calls)')
    .argument('[locator]', 'GitHub skill (owner/repo[/path]) or local folder (./my-skill)')
    .option('--json', 'Print the scan result JSON to stdout')
    .option('--out <file>', 'Write the scan result JSON to a file')
    .option('--ref <ref>', 'Git ref for GitHub skills (branch, tag or commit)')
    .option('--path <subpath>', 'Skill folder inside a GitHub repository')
    .option('--keep', 'Keep downloaded files after the scan')
    .option('--no-color', 'Disable color output')
    .option('--verbose', 'Show progress on stderr')
    .addHelpText(
      'after',
      `
What it checks:
  Shell commands and writes, network calls, file writes, secret reads, exfiltration,
  prompt injection, obfuscation and destructive commands. Files are read, never run.

Examples:
  $ skillproof scan ./my-skill
  $ skillproof scan anthropics/skills/skills/pdf --json
  $ skillproof scan ./my-skill --out scan.json

Exit codes: 0 scan ran (any risk level), 1 fetch/format error, 2 bad usage.
`,
    )
    .action(async (locator: string | undefined, raw: ScanRawOptions) => {
      await executeScan(locator ?? '', raw, { ...runtime, globalColor: program.opts().color as boolean | undefined });
    });

  /* ---------------------------------------------------------------- */
  /* adapters                                                          */
  /* ---------------------------------------------------------------- */
  const adapters = prepare(program.command('adapters'), runtime, onCommanderError);
  adapters
    .description('Show which agent adapters are installed and ready')
    .option('--no-color', 'Disable color output')
    .addHelpText(
      'after',
      `
Adapters:
  claude-code   Claude Code CLI (claude), key ANTHROPIC_API_KEY
  codex         OpenAI Codex CLI (codex), key CODEX_API_KEY or OPENAI_API_KEY
  cursor        Cursor CLI (agent or cursor-agent), key CURSOR_API_KEY
  opencode      OpenCode CLI (opencode), any provider key
  scripted      Offline simulator for demos and tests (not a measurement)
`,
    )
    .action(async (raw: AdaptersRawOptions) => {
      await executeAdapters(raw, { ...runtime, globalColor: program.opts().color as boolean | undefined });
    });

  return program;
}

/**
 * Run the CLI with an argument vector (without the node binary and script path).
 * Returns the process exit code; help and version return 0; usage errors return 2.
 */
export async function main(argv: string[], runtime: Runtime = { io: defaultIo, env: process.env }): Promise<number> {
  let commanderErrorText = '';
  const program = buildProgram(runtime, (text) => {
    commanderErrorText += text;
  });

  try {
    await program.parseAsync(argv, { from: 'user' });
    return 0;
  } catch (err) {
    const globalColor = program.opts().color as boolean | undefined;
    const color = colorEnabled(globalColor === false ? false : undefined, runtime.env, process.stdout);
    const c = colorsFor(color);

    if (err instanceof CommanderError) {
      if (err.exitCode === 0) return 0; // --help or --version was printed
      const raw = (commanderErrorText || err.message || '')
        .replace(/\s+/g, ' ')
        .replace(/^error:\s*/i, '')
        .trim();
      runtime.io.stderr(`${c.red('error:')} ${raw || 'Invalid command line.'}\n`);
      runtime.io.stderr(`${c.dim('hint: Run `skillproof --help` for usage.')}\n`);
      return 2;
    }

    if (err instanceof SkillproofError) {
      runtime.io.stderr(`${c.red('error:')} ${err.message}\n`);
      if (err.hint) runtime.io.stderr(`${c.yellow('hint:')} ${err.hint}\n`);
      return err.exitCode;
    }

    const message = err instanceof Error ? err.message : String(err);
    runtime.io.stderr(`${c.red('error:')} ${message}\n`);
    runtime.io.stderr(`${c.dim('hint: Set SKILLPROOF_DEBUG=1 to see the stack trace.')}\n`);
    if (runtime.env.SKILLPROOF_DEBUG && err instanceof Error && err.stack) {
      runtime.io.stderr(`${err.stack}\n`);
    }
    return 1;
  }
}

function isEntryPoint(): boolean {
  try {
    const argv1 = process.argv[1];
    if (!argv1) return false;
    return realpathSync(argv1) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err: unknown) => {
      process.stderr.write(`error: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = 1;
    });
}
