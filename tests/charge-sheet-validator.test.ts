import { describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import {
  countCodePoints,
  validateChargeSheet,
  type ChargeSheetValidationIssue,
} from '../server/src/validation/charge-sheet.js';

const TEXT_FIELDS = [
  { field: 'caseId', max: 64 },
  { field: 'title', max: 200 },
  { field: 'source', max: 300 },
  { field: 'defendant', max: 150 },
  { field: 'affectedParty', max: 150 },
  { field: 'act', max: 2000 },
  { field: 'question', max: 1000 },
  { field: 'judgmentType', max: 1000 },
  { field: 'noteToJudges', max: 2000 },
] as const;

const LIST_FIELDS = [
  { field: 'agreedFacts', minItems: 1, maxItems: 20, maxItemLength: 1000 },
  { field: 'openQuestions', minItems: 1, maxItems: 20, maxItemLength: 1000 },
  { field: 'evidenceRules', minItems: 1, maxItems: 15, maxItemLength: 1000 },
  { field: 'exclusions', minItems: 1, maxItems: 15, maxItemLength: 1000 },
] as const;

function validInput(): Record<string, unknown> {
  return {
    ...TRB_JS_001_CHARGE_SHEET,
    allowedVerdicts: [...TRB_JS_001_CHARGE_SHEET.allowedVerdicts],
    agreedFacts: [...TRB_JS_001_CHARGE_SHEET.agreedFacts],
    openQuestions: [...TRB_JS_001_CHARGE_SHEET.openQuestions],
    evidenceRules: [...TRB_JS_001_CHARGE_SHEET.evidenceRules],
    exclusions: [...TRB_JS_001_CHARGE_SHEET.exclusions],
  };
}

function expectInvalid(input: unknown): readonly ChargeSheetValidationIssue[] {
  const result = validateChargeSheet(input);
  expect(result.ok).toBe(false);
  if (result.ok) {
    throw new Error('Expected the charge sheet to be invalid');
  }
  expect(Object.keys(result).sort()).toEqual(['errors', 'ok']);
  return result.errors;
}

function hasIssue(
  errors: readonly ChargeSheetValidationIssue[],
  field: string,
  item?: number,
): boolean {
  return errors.some(
    (error) => error.field === field && (item === undefined ? error.item === undefined : error.item === item),
  );
}

function issueFor(
  errors: readonly ChargeSheetValidationIssue[],
  field: string,
  item?: number,
): ChargeSheetValidationIssue | undefined {
  return errors.find(
    (error) => error.field === field && (item === undefined ? error.item === undefined : error.item === item),
  );
}

describe('charge-sheet validator text fields', () => {
  it.each(TEXT_FIELDS)('$field rejects a missing value', ({ field }) => {
    const input = validInput();
    delete input[field];

    const errors = expectInvalid(input);

    expect(hasIssue(errors, field)).toBe(true);
    expect(issueFor(errors, field)?.message).toContain('required');
  });

  it.each(TEXT_FIELDS)('$field rejects an empty string', ({ field }) => {
    const input = validInput();
    input[field] = '';

    const errors = expectInvalid(input);

    expect(hasIssue(errors, field)).toBe(true);
    expect(issueFor(errors, field)?.message).toContain('must not be empty');
  });

  it.each(TEXT_FIELDS)('$field rejects text containing only spaces', ({ field }) => {
    const input = validInput();
    input[field] = '     ';

    const errors = expectInvalid(input);

    expect(hasIssue(errors, field)).toBe(true);
    expect(issueFor(errors, field)?.message).toContain('must not be empty');
  });

  it.each(TEXT_FIELDS)('$field rejects the wrong type', ({ field }) => {
    for (const wrongValue of [42, true, null, {}, []]) {
      const input = validInput();
      input[field] = wrongValue;

      const errors = expectInvalid(input);

      expect(hasIssue(errors, field)).toBe(true);
      expect(issueFor(errors, field)?.message).toContain('must be text');
    }
  });

  it.each(TEXT_FIELDS)('$field accepts exactly $max code points including emoji', ({ field, max }) => {
    const input = validInput();
    input[field] = '😀'.repeat(max);

    expect(validateChargeSheet(input).ok).toBe(true);
  });

  it.each(TEXT_FIELDS)('$field rejects $max + 1 code points including emoji', ({ field, max }) => {
    const input = validInput();
    input[field] = '😀'.repeat(max + 1);

    const errors = expectInvalid(input);

    expect(hasIssue(errors, field)).toBe(true);
    expect(issueFor(errors, field)?.message).toContain(`at most ${max}`);
  });
});

describe('charge-sheet validator allowed verdicts', () => {
  it('accepts exactly JUSTIFIED and NOT JUSTIFIED', () => {
    expect(validateChargeSheet(validInput()).ok).toBe(true);
  });

  it('accepts the two verdicts in the opposite order', () => {
    const input = validInput();
    input.allowedVerdicts = ['NOT JUSTIFIED', 'JUSTIFIED'];

    expect(validateChargeSheet(input).ok).toBe(true);
  });

  it('rejects a missing allowedVerdicts field', () => {
    const input = validInput();
    delete input.allowedVerdicts;

    const errors = expectInvalid(input);

    expect(issueFor(errors, 'allowedVerdicts')?.message).toContain('required');
  });

  it('rejects an empty verdict list', () => {
    const input = validInput();
    input.allowedVerdicts = [];

    const errors = expectInvalid(input);
    const messages = errors
      .filter((error) => error.field === 'allowedVerdicts')
      .map((error) => error.message);

    expect(messages.some((message) => message.includes('JUSTIFIED'))).toBe(true);
    expect(messages.some((message) => message.includes('NOT JUSTIFIED'))).toBe(true);
  });

  it('rejects text containing only spaces as a verdict with its item number', () => {
    const input = validInput();
    input.allowedVerdicts = ['   '];

    const errors = expectInvalid(input);

    expect(hasIssue(errors, 'allowedVerdicts', 1)).toBe(true);
  });

  it('rejects a non-list allowedVerdicts field', () => {
    for (const wrongValue of ['JUSTIFIED', 42, true, null, {}]) {
      const input = validInput();
      input.allowedVerdicts = wrongValue;

      const errors = expectInvalid(input);

      expect(issueFor(errors, 'allowedVerdicts')?.message).toContain('list');
    }
  });

  it('rejects non-text verdict items with item numbers', () => {
    const input = validInput();
    input.allowedVerdicts = [1, null];

    const errors = expectInvalid(input);

    expect(hasIssue(errors, 'allowedVerdicts', 1)).toBe(true);
    expect(hasIssue(errors, 'allowedVerdicts', 2)).toBe(true);
  });

  it('rejects a wrong verdict value with its item number', () => {
    const input = validInput();
    input.allowedVerdicts = ['JUSTIFIED', 'GUILTY'];

    const errors = expectInvalid(input);

    expect(hasIssue(errors, 'allowedVerdicts', 2)).toBe(true);
    expect(issueFor(errors, 'allowedVerdicts', 2)?.message).toContain('"JUSTIFIED" or "NOT JUSTIFIED"');
  });

  it('rejects a wrong verdict value that differs only by case', () => {
    const input = validInput();
    input.allowedVerdicts = ['justified', 'NOT JUSTIFIED'];

    const errors = expectInvalid(input);

    expect(hasIssue(errors, 'allowedVerdicts', 1)).toBe(true);
  });

  it('rejects a missing verdict', () => {
    for (const [verdicts, missingVerdict] of [
      [['JUSTIFIED'], 'NOT JUSTIFIED'],
      [['NOT JUSTIFIED'], 'JUSTIFIED'],
    ] as const) {
      const input = validInput();
      input.allowedVerdicts = [...verdicts];

      const errors = expectInvalid(input);

      expect(
        errors.some(
          (error) =>
            error.field === 'allowedVerdicts' && error.message.includes(`must include "${missingVerdict}"`),
        ),
      ).toBe(true);
    }
  });

  it('rejects an extra verdict with its item number', () => {
    const input = validInput();
    input.allowedVerdicts = ['JUSTIFIED', 'NOT JUSTIFIED', 'EXTRA'];

    const errors = expectInvalid(input);

    expect(hasIssue(errors, 'allowedVerdicts', 3)).toBe(true);
  });

  it('rejects a duplicate verdict with its item number', () => {
    for (const verdicts of [
      ['JUSTIFIED', 'JUSTIFIED'],
      ['NOT JUSTIFIED', 'NOT JUSTIFIED'],
      ['JUSTIFIED', 'NOT JUSTIFIED', 'JUSTIFIED'],
    ]) {
      const input = validInput();
      input.allowedVerdicts = verdicts;

      const errors = expectInvalid(input);

      expect(errors.some((error) => error.field === 'allowedVerdicts' && error.item !== undefined)).toBe(
        true,
      );
      expect(errors.some((error) => error.message.includes('repeats'))).toBe(true);
    }
  });
});

describe('charge-sheet validator list fields', () => {
  it.each(LIST_FIELDS)('$field rejects a missing value', ({ field }) => {
    const input = validInput();
    delete input[field];

    const errors = expectInvalid(input);

    expect(hasIssue(errors, field)).toBe(true);
    expect(issueFor(errors, field)?.message).toContain('required');
  });

  it.each(LIST_FIELDS)('$field rejects an empty list', ({ field, minItems }) => {
    const input = validInput();
    input[field] = [];

    const errors = expectInvalid(input);

    expect(hasIssue(errors, field)).toBe(true);
    expect(issueFor(errors, field)?.message).toContain(`at least ${minItems} item`);
  });

  it.each(LIST_FIELDS)('$field rejects empty and space-only items with item numbers', ({ field }) => {
    const input = validInput();
    input[field] = ['', '   '];

    const errors = expectInvalid(input);

    expect(hasIssue(errors, field, 1)).toBe(true);
    expect(hasIssue(errors, field, 2)).toBe(true);
    expect(issueFor(errors, field, 1)?.message).toContain('must not be empty');
    expect(issueFor(errors, field, 2)?.message).toContain('must not be empty');
  });

  it.each(LIST_FIELDS)('$field rejects the wrong type', ({ field }) => {
    for (const wrongValue of ['text', 42, true, null, {}]) {
      const input = validInput();
      input[field] = wrongValue;

      const errors = expectInvalid(input);

      expect(hasIssue(errors, field)).toBe(true);
      expect(issueFor(errors, field)?.message).toContain('must be a list');
    }
  });

  it.each(LIST_FIELDS)('$field rejects non-text items with item numbers', ({ field }) => {
    const input = validInput();
    input[field] = ['Valid item', 42, null];

    const errors = expectInvalid(input);

    expect(hasIssue(errors, field, 2)).toBe(true);
    expect(hasIssue(errors, field, 3)).toBe(true);
    expect(issueFor(errors, field, 2)?.message).toContain('must be text');
  });

  it.each(LIST_FIELDS)('$field accepts exactly $maxItems items', ({ field, maxItems }) => {
    const input = validInput();
    input[field] = Array.from({ length: maxItems }, (_, index) => `Item ${index + 1}`);

    expect(validateChargeSheet(input).ok).toBe(true);
  });

  it.each(LIST_FIELDS)('$field rejects $maxItems + 1 items', ({ field, maxItems }) => {
    const input = validInput();
    input[field] = Array.from({ length: maxItems + 1 }, (_, index) => `Item ${index + 1}`);

    const errors = expectInvalid(input);

    expect(hasIssue(errors, field)).toBe(true);
    expect(issueFor(errors, field)?.message).toContain(`at most ${maxItems} items`);
  });

  it.each(LIST_FIELDS)(
    '$field accepts an item of exactly $maxItemLength code points including emoji',
    ({ field, maxItemLength }) => {
      const input = validInput();
      input[field] = ['😀'.repeat(maxItemLength)];

      expect(validateChargeSheet(input).ok).toBe(true);
    },
  );

  it.each(LIST_FIELDS)(
    '$field rejects an item of $maxItemLength + 1 code points including emoji with item number',
    ({ field, maxItemLength }) => {
      const input = validInput();
      input[field] = ['Valid item', '😀'.repeat(maxItemLength + 1)];

      const errors = expectInvalid(input);

      expect(hasIssue(errors, field, 2)).toBe(true);
      expect(issueFor(errors, field, 2)?.message).toContain(`at most ${maxItemLength}`);
    },
  );
});

describe('charge-sheet validator error reporting and input handling', () => {
  it('reports several invalid fields and list items together', () => {
    const input = validInput();
    delete input.title;
    input.source = 123;
    input.question = '   ';
    input.act = 'x'.repeat(2001);
    input.allowedVerdicts = ['JUSTIFIED', 'GUILTY'];
    input.agreedFacts = ['Valid fact', '   ', '😀'.repeat(1001)];
    input.exclusions = [];
    input.unexpected = 'not allowed';

    const errors = expectInvalid(input);
    const named = errors.map((error) => `${error.field}:${error.item ?? '-'}`);

    for (const expected of [
      'title:-',
      'source:-',
      'question:-',
      'act:-',
      'allowedVerdicts:2',
      'agreedFacts:2',
      'agreedFacts:3',
      'exclusions:-',
      'unexpected:-',
    ]) {
      expect(named, `expected issue ${expected}`).toContain(expected);
    }
    expect(errors.every((error) => error.message.length > 0)).toBe(true);
  });

  it.each([null, undefined, 'text', 42, true, [], ['TRB-JS-001']])(
    'rejects input that is not an object: %s',
    (input) => {
      const errors = expectInvalid(input);

      expect(errors).toEqual([
        {
          field: 'chargeSheet',
          message: 'Charge sheet must be an object with the named fields.',
        },
      ]);
    },
  );

  it('never trims, rewrites or fills in a valid submission', () => {
    const input = validInput();
    input.title = '  Title with surrounding spaces  ';
    input.source = ' 😀 source ';
    input.noteToJudges = '  Keep every space.  ';
    const before = JSON.stringify(input);

    const result = validateChargeSheet(input);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.chargeSheet.title).toBe('  Title with surrounding spaces  ');
      expect(result.chargeSheet.source).toBe(' 😀 source ');
      expect(result.chargeSheet.noteToJudges).toBe('  Keep every space.  ');
      expect(result.chargeSheet).toBe(input);
    }
    expect(JSON.stringify(input)).toBe(before);
  });

  it('never fills in or changes an invalid submission', () => {
    const input = validInput();
    delete input.question;
    input.extra = 'not allowed';
    const before = JSON.stringify(input);

    const result = validateChargeSheet(input);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect('chargeSheet' in result).toBe(false);
    }
    expect(JSON.stringify(input)).toBe(before);
  });

  it('counts length in Unicode code points without trimming spaces', () => {
    expect(countCodePoints('😀')).toBe(1);
    expect(countCodePoints('a😀b')).toBe(3);
    expect('😀'.length).toBe(2);

    const input = validInput();
    const atLimit = ` ${'a'.repeat(198)} `;
    input.title = atLimit;
    expect(countCodePoints(atLimit)).toBe(200);
    expect(validateChargeSheet(input).ok).toBe(true);

    const overLimit = ` ${'a'.repeat(199)} `;
    input.title = overLimit;
    expect(countCodePoints(overLimit)).toBe(201);
    const errors = expectInvalid(input);
    expect(hasIssue(errors, 'title')).toBe(true);
  });
});
