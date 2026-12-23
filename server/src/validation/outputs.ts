import {
  ALLOWED_VERDICTS,
  type AllowedVerdict,
  type ChargeSheet,
} from './charge-sheet.js';

export interface SupportedStatement {
  readonly text: string;
  readonly factRefs: readonly number[];
}

export interface AdvocateOutput {
  readonly position: string;
  readonly points: readonly SupportedStatement[];
  readonly objection: string;
  readonly answer: string;
  readonly doubt: string;
  readonly closing: string;
}

export interface JudgeOutput {
  readonly verdict: AllowedVerdict;
  readonly mainPrinciple: string;
  readonly reasons: readonly SupportedStatement[];
  readonly objection: string;
  readonly answer: string;
  readonly doubt: string;
}

export interface OutputValidationIssue {
  readonly field: string;
  readonly message: string;
}

export type OutputValidationResult<T> =
  | { readonly ok: true; readonly output: T }
  | { readonly ok: false; readonly errors: readonly OutputValidationIssue[] };

const NON_EMPTY_TEXT_SCHEMA = { type: 'string', minLength: 1 } as const;

const SUPPORTED_STATEMENT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['text', 'factRefs'],
  properties: {
    text: NON_EMPTY_TEXT_SCHEMA,
    factRefs: {
      type: 'array',
      minItems: 1,
      uniqueItems: true,
      items: { type: 'integer', minimum: 1 },
    },
  },
} as const;

export const ADVOCATE_OUTPUT_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'AdvocateOutput',
  type: 'object',
  additionalProperties: false,
  required: ['position', 'points', 'objection', 'answer', 'doubt', 'closing'],
  properties: {
    position: NON_EMPTY_TEXT_SCHEMA,
    points: {
      type: 'array',
      minItems: 3,
      maxItems: 3,
      items: SUPPORTED_STATEMENT_SCHEMA,
    },
    objection: NON_EMPTY_TEXT_SCHEMA,
    answer: NON_EMPTY_TEXT_SCHEMA,
    doubt: NON_EMPTY_TEXT_SCHEMA,
    closing: NON_EMPTY_TEXT_SCHEMA,
  },
} as const;

export const JUDGE_OUTPUT_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'JudgeOutput',
  type: 'object',
  additionalProperties: false,
  required: ['verdict', 'mainPrinciple', 'reasons', 'objection', 'answer', 'doubt'],
  properties: {
    verdict: {
      type: 'string',
      enum: [...ALLOWED_VERDICTS],
    },
    mainPrinciple: NON_EMPTY_TEXT_SCHEMA,
    reasons: {
      type: 'array',
      minItems: 2,
      items: SUPPORTED_STATEMENT_SCHEMA,
    },
    objection: NON_EMPTY_TEXT_SCHEMA,
    answer: NON_EMPTY_TEXT_SCHEMA,
    doubt: NON_EMPTY_TEXT_SCHEMA,
  },
} as const;

const ADVOCATE_FIELDS = ['position', 'points', 'objection', 'answer', 'doubt', 'closing'] as const;
const JUDGE_FIELDS = ['verdict', 'mainPrinciple', 'reasons', 'objection', 'answer', 'doubt'] as const;
const STATEMENT_FIELDS = ['text', 'factRefs'] as const;

function issue(field: string, message: string): OutputValidationIssue {
  return { field, message };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(record: Record<string, unknown>, field: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, field);
}

function joinPath(prefix: string, field: string): string {
  return prefix === '' ? field : `${prefix}.${field}`;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === '' ? 0 : trimmed.split(/\s+/u).length;
}

function checkExactFields(
  record: Record<string, unknown>,
  expectedFields: readonly string[],
  prefix: string,
  errors: OutputValidationIssue[],
): void {
  const expected = new Set(expectedFields);
  for (const field of expectedFields) {
    if (!hasOwn(record, field)) {
      const path = joinPath(prefix, field);
      errors.push(issue(path, `${path} is required.`));
    }
  }
  for (const key of Object.keys(record)) {
    if (!expected.has(key)) {
      const path = joinPath(prefix, key);
      errors.push(
        issue(
          path,
          `${path} is not an allowed field; expected exactly: ${expectedFields.join(', ')}.`,
        ),
      );
    }
  }
}

function validateRequiredText(value: unknown, path: string, errors: OutputValidationIssue[]): void {
  if (typeof value !== 'string') {
    errors.push(issue(path, `${path} must be text.`));
    return;
  }
  if (value.trim() === '') {
    errors.push(issue(path, `${path} must not be empty.`));
  }
}

function validateFactRefs(
  value: unknown,
  path: string,
  factCount: number,
  errors: OutputValidationIssue[],
): void {
  if (!Array.isArray(value)) {
    errors.push(issue(path, `${path} must be a list of agreed fact numbers.`));
    return;
  }
  if (value.length === 0) {
    errors.push(issue(path, `${path} must contain at least one agreed fact number.`));
    return;
  }

  const seen = new Set<number>();
  value.forEach((raw, index) => {
    const itemPath = `${path}[${index + 1}]`;
    if (typeof raw !== 'number' || !Number.isInteger(raw)) {
      errors.push(issue(itemPath, `${itemPath} must be a whole number.`));
      return;
    }
    if (raw < 1 || raw > factCount) {
      errors.push(
        issue(
          itemPath,
          `${itemPath} must be an agreed fact number from 1 to ${factCount} (received ${raw}).`,
        ),
      );
      return;
    }
    if (seen.has(raw)) {
      errors.push(
        issue(itemPath, `${itemPath} repeats agreed fact number ${raw}; each number may be used once.`),
      );
      return;
    }
    seen.add(raw);
  });
}

function validateSupportedStatement(
  value: unknown,
  path: string,
  factCount: number,
  errors: OutputValidationIssue[],
): void {
  if (!isRecord(value)) {
    errors.push(issue(path, `${path} must be an object with exactly text and factRefs.`));
    return;
  }
  checkExactFields(value, STATEMENT_FIELDS, path, errors);
  if (hasOwn(value, 'text')) {
    validateRequiredText(value.text, `${path}.text`, errors);
  }
  if (hasOwn(value, 'factRefs')) {
    validateFactRefs(value.factRefs, `${path}.factRefs`, factCount, errors);
  }
}

function validatePoints(
  value: unknown,
  factCount: number,
  errors: OutputValidationIssue[],
): void {
  const path = 'points';
  if (!Array.isArray(value)) {
    errors.push(issue(path, `${path} must be a list of exactly 3 points.`));
    return;
  }
  if (value.length !== 3) {
    errors.push(issue(path, `${path} must contain exactly 3 items (received ${value.length}).`));
  }
  value.forEach((item, index) => {
    validateSupportedStatement(item, `${path}[${index + 1}]`, factCount, errors);
  });
}

function validateReasons(
  value: unknown,
  factCount: number,
  errors: OutputValidationIssue[],
): void {
  const path = 'reasons';
  if (!Array.isArray(value)) {
    errors.push(issue(path, `${path} must be a list of at least 2 reasons.`));
    return;
  }
  if (value.length < 2) {
    errors.push(issue(path, `${path} must contain at least 2 items (received ${value.length}).`));
  }
  value.forEach((item, index) => {
    validateSupportedStatement(item, `${path}[${index + 1}]`, factCount, errors);
  });
}

function parseOutputObject(
  raw: unknown,
): { readonly ok: true; readonly value: Record<string, unknown> } | {
  readonly ok: false;
  readonly errors: readonly OutputValidationIssue[];
} {
  if (typeof raw !== 'string') {
    return {
      ok: false,
      errors: [issue('output', 'Output must be text containing exactly one JSON object.')],
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      errors: [
        issue(
          'output',
          'Output must be exactly one valid JSON object with no prose, code fence or other text.',
        ),
      ],
    };
  }
  if (!isRecord(parsed)) {
    return {
      ok: false,
      errors: [issue('output', 'Output must be a single JSON object, not a list, null or another value.')],
    };
  }
  return { ok: true, value: parsed };
}

export function validateAdvocateOutputValue(
  value: unknown,
  chargeSheet: ChargeSheet,
): OutputValidationResult<AdvocateOutput> {
  if (!isRecord(value)) {
    return {
      ok: false,
      errors: [issue('output', 'Output must be a single JSON object, not a list, null or another value.')],
    };
  }

  const errors: OutputValidationIssue[] = [];
  const factCount = chargeSheet.agreedFacts.length;
  checkExactFields(value, ADVOCATE_FIELDS, '', errors);

  for (const field of ['position', 'objection', 'answer', 'doubt', 'closing'] as const) {
    if (hasOwn(value, field)) {
      validateRequiredText(value[field], field, errors);
    }
  }
  if (hasOwn(value, 'points')) {
    validatePoints(value.points, factCount, errors);
  }
  if (hasOwn(value, 'closing') && typeof value.closing === 'string' && value.closing.trim() !== '') {
    const words = countWords(value.closing);
    if (words > 120) {
      errors.push(issue('closing', `closing must be 120 words or fewer (received ${words}).`));
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, output: value as unknown as AdvocateOutput };
}

export function validateAdvocateOutput(
  raw: string,
  chargeSheet: ChargeSheet,
): OutputValidationResult<AdvocateOutput> {
  const parsed = parseOutputObject(raw);
  if (!parsed.ok) {
    return parsed;
  }
  return validateAdvocateOutputValue(parsed.value, chargeSheet);
}

export function validateJudgeOutputValue(
  value: unknown,
  chargeSheet: ChargeSheet,
): OutputValidationResult<JudgeOutput> {
  if (!isRecord(value)) {
    return {
      ok: false,
      errors: [issue('output', 'Output must be a single JSON object, not a list, null or another value.')],
    };
  }

  const errors: OutputValidationIssue[] = [];
  const factCount = chargeSheet.agreedFacts.length;
  checkExactFields(value, JUDGE_FIELDS, '', errors);

  if (hasOwn(value, 'verdict')) {
    const verdict = value.verdict;
    if (
      typeof verdict !== 'string' ||
      !(ALLOWED_VERDICTS as readonly string[]).includes(verdict)
    ) {
      errors.push(
        issue(
          'verdict',
          'verdict must be exactly "JUSTIFIED" or exactly "NOT JUSTIFIED", with no other text, surrounding spaces, different letter case or comments.',
        ),
      );
    }
  }
  for (const field of ['mainPrinciple', 'objection', 'answer', 'doubt'] as const) {
    if (hasOwn(value, field)) {
      validateRequiredText(value[field], field, errors);
    }
  }
  if (hasOwn(value, 'reasons')) {
    validateReasons(value.reasons, factCount, errors);
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, output: value as unknown as JudgeOutput };
}

export function validateJudgeOutput(
  raw: string,
  chargeSheet: ChargeSheet,
): OutputValidationResult<JudgeOutput> {
  const parsed = parseOutputObject(raw);
  if (!parsed.ok) {
    return parsed;
  }
  return validateJudgeOutputValue(parsed.value, chargeSheet);
}
