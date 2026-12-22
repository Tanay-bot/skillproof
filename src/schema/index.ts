/**
 * Result document validation against `schema/result.schema.json` (draft 2020-12).
 */
import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsImport from 'ajv-formats';
import type { ErrorObject, ValidateFunction } from 'ajv';

// ajv-formats is CommonJS. NodeNext types treat the default import as the
// namespace object, while the runtime default export is the plugin function.
type AddFormatsFn = (ajv: Ajv2020) => Ajv2020;
const addFormats: AddFormatsFn =
  (addFormatsImport as unknown as { default?: AddFormatsFn }).default ??
  (addFormatsImport as unknown as AddFormatsFn);
import type { ResultDocument } from '../core/types.js';
import { SchemaError } from '../core/errors.js';

let cachedValidator: ValidateFunction | null = null;

/** Reads the published schema once and compiles a strict validator. */
function getValidator(): ValidateFunction {
  if (cachedValidator) return cachedValidator;
  const schemaUrl = new URL('../../schema/result.schema.json', import.meta.url);
  const schema = JSON.parse(readFileSync(schemaUrl, 'utf8')) as Record<string, unknown>;
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  cachedValidator = ajv.compile(schema);
  return cachedValidator;
}

/** Turns `/score/grade` into `score.grade` and adds the reason from params. */
function formatError(error: ErrorObject): string {
  const rawPath = error.instancePath || '';
  const path = rawPath
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => segment.replace(/~1/g, '/').replace(/~0/g, '~'))
    .join('.');
  const where = path || '(root)';
  const params = error.params as Record<string, unknown>;
  let detail = error.message ?? 'is invalid';
  if (error.keyword === 'enum' && Array.isArray(params.allowedValues)) {
    detail = `must be one of: ${params.allowedValues.map((v) => JSON.stringify(v)).join(', ')}`;
  } else if (error.keyword === 'additionalProperties' && typeof params.additionalProperty === 'string') {
    detail = `unexpected property "${params.additionalProperty}"`;
  } else if (error.keyword === 'required' && typeof params.missingProperty === 'string') {
    return `${path ? `${path}.` : ''}${params.missingProperty}: is required`;
  } else if (error.keyword === 'const' && 'allowedValue' in params) {
    detail = `must equal ${JSON.stringify(params.allowedValue)}`;
  }
  return `${where}: ${detail}`;
}

/**
 * Validates an unknown value against the result schema.
 * Never throws for invalid input; returns the list of readable errors.
 */
export function validateResult(value: unknown): { valid: boolean; errors: string[] } {
  const validate = getValidator();
  const valid = validate(value) === true;
  if (valid) return { valid: true, errors: [] };
  const errors = (validate.errors ?? []).map(formatError);
  // Deduplicate while keeping order (Ajv can report the same branch twice).
  const seen = new Set<string>();
  const unique = errors.filter((message) => {
    if (seen.has(message)) return false;
    seen.add(message);
    return true;
  });
  return { valid: false, errors: unique.length > 0 ? unique : ['(root): does not match the result schema'] };
}

/** Throws SchemaError when the value is not a valid result document. */
export function assertValidResult(value: unknown): asserts value is ResultDocument {
  const { valid, errors } = validateResult(value);
  if (valid) return;
  const first = errors[0] ?? '(root): does not match the result schema';
  const more = errors.length > 1 ? ` (+${errors.length - 1} more)` : '';
  throw new SchemaError(`Result failed schema validation: ${first}${more}`, {
    hint: 'The published format is schema/result.schema.json (schema 1.0). Re-run the check or report a bug with the JSON output.',
  });
}
