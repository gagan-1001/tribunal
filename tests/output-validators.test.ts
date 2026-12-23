import { describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import {
  ADVOCATE_OUTPUT_SCHEMA,
  JUDGE_OUTPUT_SCHEMA,
  countWords,
  validateAdvocateOutput,
  validateAdvocateOutputValue,
  validateJudgeOutput,
  validateJudgeOutputValue,
  type OutputValidationIssue,
} from '../server/src/validation/outputs.js';

function validAdvocate(): Record<string, unknown> {
  return {
    position: 'The killing was a tragic last resort to protect people from a danger Jon could see coming.',
    points: [
      { text: 'Daenerys attacked a surrendered city.', factRefs: [2, 3] },
      { text: 'She promised the same method in other lands.', factRefs: [4] },
      { text: 'She refused mercy.', factRefs: [5] },
    ],
    objection: 'Daenerys was unarmed and not attacking Jon.',
    answer: 'True, but Jon faced a danger he could see and had no working public process.',
    doubt: 'Whether Jon could have restrained Daenerys without killing her.',
    closing: 'Jon gained nothing and refused his own claim. He acted to stop a danger he saw coming.',
  };
}

function validJudge(): Record<string, unknown> {
  return {
    verdict: 'JUSTIFIED',
    mainPrinciple: 'The rule behind the act and lawful authority.',
    reasons: [
      { text: 'Daenerys kept attacking after surrender.', factRefs: [2, 3] },
      { text: 'She announced more wars.', factRefs: [4] },
    ],
    objection: 'Jon used private force without a public process.',
    answer: 'The institutions had collapsed, and he faced an immediate danger.',
    doubt: 'Whether another authority could have restrained her without killing her.',
  };
}

function expectAdvocateInvalid(raw: unknown): readonly OutputValidationIssue[] {
  const result = validateAdvocateOutput(raw as string, TRB_JS_001_CHARGE_SHEET);
  expect(result.ok).toBe(false);
  if (result.ok) {
    throw new Error('Expected the advocate output to be invalid');
  }
  expect(Object.keys(result).sort()).toEqual(['errors', 'ok']);
  return result.errors;
}

function expectJudgeInvalid(raw: unknown): readonly OutputValidationIssue[] {
  const result = validateJudgeOutput(raw as string, TRB_JS_001_CHARGE_SHEET);
  expect(result.ok).toBe(false);
  if (result.ok) {
    throw new Error('Expected the judge output to be invalid');
  }
  expect(Object.keys(result).sort()).toEqual(['errors', 'ok']);
  return result.errors;
}

function issueFields(errors: readonly OutputValidationIssue[]): string[] {
  return errors.map((error) => error.field);
}

function expectField(errors: readonly OutputValidationIssue[], field: string): void {
  expect(issueFields(errors)).toContain(field);
}

const BAD_ENVELOPES: ReadonlyArray<{ readonly name: string; readonly raw: string }> = [
  { name: 'prose', raw: 'Here is my answer: {"position":"x"}' },
  { name: 'JSON inside a code fence', raw: '```json\n{"position":"x"}\n```' },
  { name: 'a list', raw: '[]' },
  { name: 'null', raw: 'null' },
  { name: 'cut-off JSON', raw: '{"position":"x","points":[' },
  { name: 'two JSON objects', raw: '{} {}' },
  { name: 'a JSON string', raw: '"justified"' },
  { name: 'a JSON number', raw: '42' },
];

describe('output word counting', () => {
  it('counts words by splitting on whitespace', () => {
    expect(countWords('one two three')).toBe(3);
    expect(countWords('  one\t two\nthree  ')).toBe(3);
    expect(countWords('one')).toBe(1);
  });
});

const ALLOWED_SCHEMA_KEYWORDS = new Set([
  'type',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'enum',
]);

/** Collects schema keywords, treating property names and enum values as data. */
function collectSchemaKeywords(schema: unknown, keywords = new Set<string>()): Set<string> {
  if (schema === null || typeof schema !== 'object' || Array.isArray(schema)) {
    return keywords;
  }
  for (const [key, value] of Object.entries(schema as Record<string, unknown>)) {
    keywords.add(key);
    if (key === 'properties' && value !== null && typeof value === 'object' && !Array.isArray(value)) {
      for (const child of Object.values(value as Record<string, unknown>)) {
        collectSchemaKeywords(child, keywords);
      }
    } else if (key === 'items') {
      collectSchemaKeywords(value, keywords);
    }
  }
  return keywords;
}

describe('output schemas', () => {
  it('advocate schema requires exactly the six fields', () => {
    expect(ADVOCATE_OUTPUT_SCHEMA.required).toEqual([
      'position',
      'points',
      'objection',
      'answer',
      'doubt',
      'closing',
    ]);
    expect(ADVOCATE_OUTPUT_SCHEMA.additionalProperties).toBe(false);
    expect(ADVOCATE_OUTPUT_SCHEMA.properties.points.type).toBe('array');
    expect(ADVOCATE_OUTPUT_SCHEMA.properties.points.items.additionalProperties).toBe(false);
    expect(ADVOCATE_OUTPUT_SCHEMA.properties.points.items.properties.factRefs.type).toBe('array');
  });

  it('judge schema requires exactly the six fields and exact verdicts', () => {
    expect(JUDGE_OUTPUT_SCHEMA.required).toEqual([
      'verdict',
      'mainPrinciple',
      'reasons',
      'objection',
      'answer',
      'doubt',
    ]);
    expect(JUDGE_OUTPUT_SCHEMA.additionalProperties).toBe(false);
    expect(JUDGE_OUTPUT_SCHEMA.properties.verdict.enum).toEqual([
      'JUSTIFIED',
      'NOT JUSTIFIED',
    ]);
    expect(JUDGE_OUTPUT_SCHEMA.properties.reasons.type).toBe('array');
    expect(JUDGE_OUTPUT_SCHEMA.properties.reasons.items.additionalProperties).toBe(false);
    expect(JUDGE_OUTPUT_SCHEMA.properties.reasons.items.properties.factRefs.type).toBe('array');
  });

  it.each([
    { name: 'advocate', schema: ADVOCATE_OUTPUT_SCHEMA },
    { name: 'judge', schema: JUDGE_OUTPUT_SCHEMA },
  ])('$name schema contains only the provider-safe keywords', ({ schema }) => {
    const keywords = collectSchemaKeywords(schema);
    expect(keywords.size).toBeGreaterThan(0);
    expect([...keywords].filter((keyword) => !ALLOWED_SCHEMA_KEYWORDS.has(keyword))).toEqual([]);
  });
});

describe('advocate output validator', () => {
  it('accepts a valid output unchanged', () => {
    const value = validAdvocate();
    const raw = JSON.stringify(value);
    const result = validateAdvocateOutput(raw, TRB_JS_001_CHARGE_SHEET);

    expect(result).toEqual({ ok: true, output: value });
    expect(raw).toContain('tragic last resort');
  });

  it('accepts the parsed value form', () => {
    const value = validAdvocate();
    expect(validateAdvocateOutputValue(value, TRB_JS_001_CHARGE_SHEET)).toEqual({
      ok: true,
      output: value,
    });
  });

  it.each(BAD_ENVELOPES)('rejects $name', ({ raw }) => {
    const errors = expectAdvocateInvalid(raw);
    expect(errors).toHaveLength(1);
    expect(errors[0]!.field).toBe('output');
  });

  it('reports every missing and extra field', () => {
    const value = validAdvocate();
    delete value.position;
    delete value.doubt;
    value.extra = 'not allowed';

    const errors = expectAdvocateInvalid(JSON.stringify(value));

    expectField(errors, 'position');
    expectField(errors, 'doubt');
    expectField(errors, 'extra');
  });

  it.each(['position', 'objection', 'answer', 'doubt', 'closing'])(
    'rejects empty or whitespace-only %s',
    (field) => {
      for (const empty of ['', '   \n\t']) {
        const value = validAdvocate();
        value[field] = empty;
        const errors = expectAdvocateInvalid(JSON.stringify(value));
        expectField(errors, field);
      }
    },
  );

  it.each([2, 4])('rejects %i argument points', (count) => {
    const value = validAdvocate();
    value.points = Array.from({ length: count }, (_, index) => ({
      text: `Point ${index + 1}`,
      factRefs: [1],
    }));

    const errors = expectAdvocateInvalid(JSON.stringify(value));

    expectField(errors, 'points');
    expect(errors.find((error) => error.field === 'points')?.message).toContain('exactly 3');
  });

  it('rejects empty point text and wrong point fields', () => {
    const value = validAdvocate();
    const points = value.points as Array<Record<string, unknown>>;
    points[0]!.text = '';
    delete points[1]!.factRefs;
    points[2]!.extra = 'no';

    const errors = expectAdvocateInvalid(JSON.stringify(value));

    expectField(errors, 'points[1].text');
    expectField(errors, 'points[2].factRefs');
    expectField(errors, 'points[3].extra');
  });

  it.each([
    { name: 'empty', factRefs: [] },
    { name: 'zero', factRefs: [0] },
    { name: 'too high', factRefs: [9] },
    { name: 'decimal', factRefs: [1.5] },
    { name: 'repeated', factRefs: [1, 1] },
    { name: 'text', factRefs: ['1'] },
    { name: 'negative', factRefs: [-1] },
    { name: 'not a list', factRefs: 1 },
  ])('rejects factRefs that are $name', ({ factRefs }) => {
    const value = validAdvocate();
    const points = value.points as Array<Record<string, unknown>>;
    points[1]!.factRefs = factRefs;

    const errors = expectAdvocateInvalid(JSON.stringify(value));

    expect(errors.some((error) => error.field.startsWith('points[2].factRefs'))).toBe(true);
  });

  it('accepts a closing of exactly 120 words and rejects 121', () => {
    const value = validAdvocate();
    value.closing = Array.from({ length: 120 }, (_, index) => `word${index + 1}`).join(' ');
    expect(validateAdvocateOutput(JSON.stringify(value), TRB_JS_001_CHARGE_SHEET).ok).toBe(true);

    value.closing = Array.from({ length: 121 }, (_, index) => `word${index + 1}`).join(' ');
    const errors = expectAdvocateInvalid(JSON.stringify(value));

    expectField(errors, 'closing');
    expect(errors.find((error) => error.field === 'closing')?.message).toContain('120');
    expect(JSON.stringify(value)).toContain('word121');
  });

  it('reports all broken rules at once without repairing the output', () => {
    const value = validAdvocate();
    value.position = '';
    value.points = [
      { text: 'Only one', factRefs: [1] },
      { text: '', factRefs: [0, 0] },
    ];
    value.extra = true;
    value.closing = Array.from({ length: 121 }, () => 'word').join(' ');
    const raw = JSON.stringify(value);

    const errors = expectAdvocateInvalid(raw);

    expectField(errors, 'position');
    expectField(errors, 'points');
    expectField(errors, 'points[2].text');
    expectField(errors, 'points[2].factRefs[1]');
    expectField(errors, 'points[2].factRefs[2]');
    expectField(errors, 'closing');
    expectField(errors, 'extra');
    expect(raw).toBe(JSON.stringify(value));
  });

  it('does not enforce the prompt sentence guidance', () => {
    const value = validAdvocate();
    value.points = [
      { text: 'One sentence.', factRefs: [1] },
      { text: 'Short.', factRefs: [2] },
      { text: 'Brief.', factRefs: [3] },
    ];
    value.objection = 'Short.';
    value.answer = 'Brief.';

    expect(validateAdvocateOutput(JSON.stringify(value), TRB_JS_001_CHARGE_SHEET).ok).toBe(true);
  });
});

describe('judge output validator', () => {
  it.each(['JUSTIFIED', 'NOT JUSTIFIED'])('accepts verdict %s unchanged', (verdict) => {
    const value = validJudge();
    value.verdict = verdict;
    const raw = JSON.stringify(value);
    const result = validateJudgeOutput(raw, TRB_JS_001_CHARGE_SHEET);

    expect(result).toEqual({ ok: true, output: value });
  });

  it('accepts the parsed value form', () => {
    const value = validJudge();
    expect(validateJudgeOutputValue(value, TRB_JS_001_CHARGE_SHEET)).toEqual({
      ok: true,
      output: value,
    });
  });

  it.each(BAD_ENVELOPES)('rejects $name', ({ raw }) => {
    const errors = expectJudgeInvalid(raw);
    expect(errors).toHaveLength(1);
    expect(errors[0]!.field).toBe('output');
  });

  it.each(['MAYBE', 'justified', 'JUSTIFIED.', ' JUSTIFIED', 'JUSTIFIED ', '', 'JUSTIFIED because'])(
    'rejects verdict value %j without trimming or changing case',
    (verdict) => {
      const value = validJudge();
      value.verdict = verdict;

      const errors = expectJudgeInvalid(JSON.stringify(value));

      expectField(errors, 'verdict');
    },
  );

  it('reports every missing and extra field', () => {
    const value = validJudge();
    delete value.mainPrinciple;
    delete value.doubt;
    value.extra = 'not allowed';

    const errors = expectJudgeInvalid(JSON.stringify(value));

    expectField(errors, 'mainPrinciple');
    expectField(errors, 'doubt');
    expectField(errors, 'extra');
  });

  it.each(['mainPrinciple', 'objection', 'answer', 'doubt'])(
    'rejects empty or whitespace-only %s',
    (field) => {
      for (const empty of ['', '   \n\t']) {
        const value = validJudge();
        value[field] = empty;
        const errors = expectJudgeInvalid(JSON.stringify(value));
        expectField(errors, field);
      }
    },
  );

  it('rejects 1 reason and accepts 2 or more', () => {
    const value = validJudge();
    value.reasons = [{ text: 'Only reason.', factRefs: [1] }];
    const errors = expectJudgeInvalid(JSON.stringify(value));
    expectField(errors, 'reasons');
    expect(errors.find((error) => error.field === 'reasons')?.message).toContain('at least 2');

    value.reasons = [
      { text: 'First.', factRefs: [1] },
      { text: 'Second.', factRefs: [2] },
      { text: 'Third.', factRefs: [3] },
    ];
    expect(validateJudgeOutput(JSON.stringify(value), TRB_JS_001_CHARGE_SHEET).ok).toBe(true);
  });

  it('rejects empty reason text and wrong reason fields', () => {
    const value = validJudge();
    const reasons = value.reasons as Array<Record<string, unknown>>;
    reasons[0]!.text = '';
    delete reasons[1]!.factRefs;
    reasons[1]!.extra = 'no';

    const errors = expectJudgeInvalid(JSON.stringify(value));

    expectField(errors, 'reasons[1].text');
    expectField(errors, 'reasons[2].factRefs');
    expectField(errors, 'reasons[2].extra');
  });

  it.each([
    { name: 'empty', factRefs: [] },
    { name: 'zero', factRefs: [0] },
    { name: 'too high', factRefs: [9] },
    { name: 'decimal', factRefs: [1.5] },
    { name: 'repeated', factRefs: [1, 1] },
    { name: 'text', factRefs: ['1'] },
    { name: 'negative', factRefs: [-1] },
    { name: 'not a list', factRefs: 1 },
  ])('rejects factRefs that are $name', ({ factRefs }) => {
    const value = validJudge();
    const reasons = value.reasons as Array<Record<string, unknown>>;
    reasons[1]!.factRefs = factRefs;

    const errors = expectJudgeInvalid(JSON.stringify(value));

    expect(errors.some((error) => error.field.startsWith('reasons[2].factRefs'))).toBe(true);
  });

  it('reports all broken rules at once without repairing the output', () => {
    const value = validJudge();
    value.verdict = 'justified';
    value.mainPrinciple = '';
    value.reasons = [{ text: '', factRefs: [0, 0] }];
    value.extra = true;
    const raw = JSON.stringify(value);

    const errors = expectJudgeInvalid(raw);

    expectField(errors, 'verdict');
    expectField(errors, 'mainPrinciple');
    expectField(errors, 'reasons');
    expectField(errors, 'reasons[1].text');
    expectField(errors, 'reasons[1].factRefs[1]');
    expectField(errors, 'reasons[1].factRefs[2]');
    expectField(errors, 'extra');
    expect(raw).toBe(JSON.stringify(value));
  });

  it('does not enforce the prompt sentence guidance', () => {
    const value = validJudge();
    value.reasons = [
      { text: 'One sentence.', factRefs: [1] },
      { text: 'Short.', factRefs: [2] },
    ];
    value.objection = 'Short.';
    value.answer = 'Brief.';

    expect(validateJudgeOutput(JSON.stringify(value), TRB_JS_001_CHARGE_SHEET).ok).toBe(true);
  });
});
