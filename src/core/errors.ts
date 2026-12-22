/**
 * Error types shared across modules. Every user-facing error has a short
 * message and an optional hint that tells the user what to do next.
 */
export class SkillproofError extends Error {
  readonly hint?: string;
  readonly exitCode: number;
  constructor(message: string, options: { hint?: string; exitCode?: number; cause?: unknown } = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = new.target.name;
    this.hint = options.hint;
    this.exitCode = options.exitCode ?? 1;
  }
}

/** The skill folder does not match the Agent Skills format. */
export class SkillFormatError extends SkillproofError {
  constructor(message: string, hint?: string) {
    super(message, { hint: hint ?? 'A skill is a folder with a SKILL.md file with YAML frontmatter: name and description.' });
  }
}

/** The locator could not be parsed or the skill could not be fetched. */
export class FetchError extends SkillproofError {}

/** Bad command-line usage. */
export class UsageError extends SkillproofError {
  constructor(message: string, hint?: string) {
    super(message, { hint, exitCode: 2 });
  }
}

/** The selected adapter or sandbox can not run on this machine. */
export class EnvironmentError extends SkillproofError {}

/** A result document failed schema validation. */
export class SchemaError extends SkillproofError {}
