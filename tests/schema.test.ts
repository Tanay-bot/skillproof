import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateResult, assertValidResult } from '../src/schema/index.js';
import { SchemaError } from '../src/core/errors.js';

function loadFixture(): Record<string, any> {
  return JSON.parse(readFileSync(new URL('../fixtures/sample-result.json', import.meta.url), 'utf8'));
}

test('schema: the sample fixture is valid', () => {
  const doc = loadFixture();
  assert.deepEqual(validateResult(doc), { valid: true, errors: [] });
  assert.doesNotThrow(() => assertValidResult(doc));
});

test('schema: missing required fields are reported with readable paths', () => {
  const doc = loadFixture();
  delete doc.score.grade;
  const res = validateResult(doc);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('score.grade') && e.includes('required')), res.errors.join(' | '));

  const doc2 = loadFixture();
  delete doc2.impact;
  const res2 = validateResult(doc2);
  assert.equal(res2.valid, false);
  assert.ok(res2.errors.some((e) => e.startsWith('impact: is required')), res2.errors.join(' | '));
});

test('schema: bad enum values list the allowed values', () => {
  const doc = loadFixture();
  doc.score.grade = 'Z';
  const res = validateResult(doc);
  assert.equal(res.valid, false);
  const msg = res.errors.find((e) => e.includes('score.grade')) ?? '';
  assert.match(msg, /must be one of/);
  assert.match(msg, /"A\+"/);
  assert.match(msg, /"F"/);
});

test('schema: extra properties are rejected at the top level and in nested objects', () => {
  const doc = loadFixture();
  doc.unexpected = true;
  let res = validateResult(doc);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('unexpected property "unexpected"')), res.errors.join(' | '));

  const doc2 = loadFixture();
  doc2.impact.extraField = 1;
  res = validateResult(doc2);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('impact') && e.includes('unexpected property "extraField"')), res.errors.join(' | '));
});

test('schema: negative metrics, bad ids and wrong consts are rejected', () => {
  const doc = loadFixture();
  doc.runs[0].tokensIn = -5;
  let res = validateResult(doc);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.startsWith('runs.0.tokensIn')), res.errors.join(' | '));

  const doc2 = loadFixture();
  doc2.id = 'Not A Valid Id';
  res = validateResult(doc2);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.startsWith('id')), res.errors.join(' | '));

  const doc3 = loadFixture();
  doc3.schemaVersion = '2.0';
  res = validateResult(doc3);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.startsWith('schemaVersion')), res.errors.join(' | '));

  const doc4 = loadFixture();
  doc4.checkedAt = 'yesterday';
  res = validateResult(doc4);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.startsWith('checkedAt')), res.errors.join(' | '));
});

test('schema: empty tasks or runs arrays are rejected', () => {
  const doc = loadFixture();
  doc.tasks = [];
  doc.runs = [];
  const res = validateResult(doc);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.startsWith('tasks')), res.errors.join(' | '));
  assert.ok(res.errors.some((e) => e.startsWith('runs')), res.errors.join(' | '));
});

test('schema: non-object values are rejected without throwing', () => {
  for (const bad of [null, undefined, 'result', 42, [], true]) {
    const res = validateResult(bad);
    assert.equal(res.valid, false);
    assert.ok(res.errors.length > 0);
  }
});

test('schema: assertValidResult throws SchemaError with a hint', () => {
  const doc = loadFixture();
  doc.impact.verdict = 'maybe';
  let thrown: unknown;
  try {
    assertValidResult(doc);
  } catch (error) {
    thrown = error;
  }
  assert.ok(thrown instanceof SchemaError);
  const err = thrown as SchemaError;
  assert.match(err.message, /failed schema validation/);
  assert.match(err.message, /impact\.verdict/);
  assert.ok(err.hint && err.hint.length > 0);
  assert.equal(err.exitCode, 1);
});

test('schema: validation does not mutate the input and is stable across calls', () => {
  const doc = loadFixture();
  const snapshot = JSON.stringify(doc);
  validateResult(doc);
  validateResult({ ...doc, score: { ...doc.score, grade: 'nope' } });
  validateResult(doc);
  assert.equal(JSON.stringify(doc), snapshot);
});
