export const ALLOWED_VERDICTS = ['JUSTIFIED', 'NOT JUSTIFIED'] as const;

export type AllowedVerdict = (typeof ALLOWED_VERDICTS)[number];

export const CHARGE_SHEET_LIST_LIMITS = {
  agreedFacts: { minItems: 1, maxItems: 20, maxItemLength: 1000 },
  openQuestions: { minItems: 1, maxItems: 20, maxItemLength: 1000 },
  evidenceRules: { minItems: 1, maxItems: 15, maxItemLength: 1000 },
  exclusions: { minItems: 1, maxItems: 15, maxItemLength: 1000 },
} as const;

export type ListFieldName = keyof typeof CHARGE_SHEET_LIST_LIMITS;

export interface ChargeSheet {
  readonly caseId: string;
  readonly title: string;
  readonly source: string;
  readonly defendant: string;
  readonly affectedParty: string;
  readonly act: string;
  readonly question: string;
  readonly allowedVerdicts: readonly AllowedVerdict[];
  readonly judgmentType: string;
  readonly agreedFacts: readonly string[];
  readonly openQuestions: readonly string[];
  readonly noteToJudges: string;
  readonly evidenceRules: readonly string[];
  readonly exclusions: readonly string[];
}

export interface ChargeSheetValidationIssue {
  readonly field: string;
  readonly item?: number;
  readonly message: string;
}

export type ChargeSheetValidationResult =
  | { readonly ok: true; readonly chargeSheet: ChargeSheet }
  | { readonly ok: false; readonly errors: readonly ChargeSheetValidationIssue[] };

type TextFieldName =
  | 'caseId'
  | 'title'
  | 'source'
  | 'defendant'
  | 'affectedParty'
  | 'act'
  | 'question'
  | 'judgmentType'
  | 'noteToJudges';

const TEXT_FIELDS: ReadonlyArray<{ readonly field: TextFieldName; readonly maxLength: number }> = [
  { field: 'caseId', maxLength: 64 },
  { field: 'title', maxLength: 200 },
  { field: 'source', maxLength: 300 },
  { field: 'defendant', maxLength: 150 },
  { field: 'affectedParty', maxLength: 150 },
  { field: 'act', maxLength: 2000 },
  { field: 'question', maxLength: 1000 },
  { field: 'judgmentType', maxLength: 1000 },
  { field: 'noteToJudges', maxLength: 2000 },
];

const LIST_FIELD_ORDER: readonly ListFieldName[] = [
  'agreedFacts',
  'openQuestions',
  'evidenceRules',
  'exclusions',
];

const KNOWN_FIELDS = new Set<string>([
  ...TEXT_FIELDS.map((entry) => entry.field),
  'allowedVerdicts',
  ...LIST_FIELD_ORDER,
]);

export function countCodePoints(text: string): number {
  return [...text].length;
}

function makeIssue(
  field: string,
  item: number | undefined,
  message: string,
): ChargeSheetValidationIssue {
  return item === undefined ? { field, message } : { field, item, message };
}

function fieldLabel(field: string, item: number | undefined): string {
  return item === undefined ? field : `${field} item ${item}`;
}

function validateTextValue(
  value: unknown,
  field: string,
  maxLength: number,
  item: number | undefined,
  errors: ChargeSheetValidationIssue[],
): void {
  const label = fieldLabel(field, item);
  if (typeof value !== 'string') {
    errors.push(makeIssue(field, item, `${label} must be text.`));
    return;
  }
  if (value.trim() === '') {
    errors.push(makeIssue(field, item, `${label} must not be empty.`));
    return;
  }
  const length = countCodePoints(value);
  if (length > maxLength) {
    errors.push(
      makeIssue(
        field,
        item,
        `${label} must be at most ${maxLength} characters (received ${length}).`,
      ),
    );
  }
}

function readField(
  input: Record<string, unknown>,
  field: string,
): { readonly present: boolean; readonly value: unknown } {
  if (!Object.prototype.hasOwnProperty.call(input, field) || input[field] === undefined) {
    return { present: false, value: undefined };
  }
  return { present: true, value: input[field] };
}

function validateAllowedVerdicts(
  input: Record<string, unknown>,
  errors: ChargeSheetValidationIssue[],
): void {
  const field = 'allowedVerdicts';
  const { present, value } = readField(input, field);
  if (!present) {
    errors.push(makeIssue(field, undefined, `${field} is required.`));
    return;
  }
  if (!Array.isArray(value)) {
    errors.push(
      makeIssue(field, undefined, `${field} must be a list containing JUSTIFIED and NOT JUSTIFIED.`),
    );
    return;
  }

  const seen = new Set<string>();
  value.forEach((raw, index) => {
    const item = index + 1;
    if (typeof raw !== 'string') {
      errors.push(makeIssue(field, item, `${field} item ${item} must be text.`));
      return;
    }
    if (raw !== 'JUSTIFIED' && raw !== 'NOT JUSTIFIED') {
      errors.push(
        makeIssue(field, item, `${field} item ${item} must be "JUSTIFIED" or "NOT JUSTIFIED".`),
      );
      return;
    }
    if (seen.has(raw)) {
      errors.push(
        makeIssue(
          field,
          item,
          `${field} item ${item} repeats "${raw}"; each allowed verdict must appear once.`,
        ),
      );
      return;
    }
    seen.add(raw);
  });

  for (const verdict of ALLOWED_VERDICTS) {
    if (!seen.has(verdict)) {
      errors.push(makeIssue(field, undefined, `${field} must include "${verdict}".`));
    }
  }
}

function validateListField(
  input: Record<string, unknown>,
  field: ListFieldName,
  errors: ChargeSheetValidationIssue[],
): void {
  const limits = CHARGE_SHEET_LIST_LIMITS[field];
  const { present, value } = readField(input, field);
  if (!present) {
    errors.push(makeIssue(field, undefined, `${field} is required.`));
    return;
  }
  if (!Array.isArray(value)) {
    errors.push(makeIssue(field, undefined, `${field} must be a list of text items.`));
    return;
  }
  if (value.length < limits.minItems) {
    errors.push(
      makeIssue(
        field,
        undefined,
        `${field} must contain at least ${limits.minItems} item${limits.minItems === 1 ? '' : 's'} (received ${value.length}).`,
      ),
    );
  }
  if (value.length > limits.maxItems) {
    errors.push(
      makeIssue(
        field,
        undefined,
        `${field} must contain at most ${limits.maxItems} items (received ${value.length}).`,
      ),
    );
  }
  for (let index = 0; index < value.length; index += 1) {
    validateTextValue(value[index], field, limits.maxItemLength, index + 1, errors);
  }
}

export function validateChargeSheet(input: unknown): ChargeSheetValidationResult {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return {
      ok: false,
      errors: [
        {
          field: 'chargeSheet',
          message: 'Charge sheet must be an object with the named fields.',
        },
      ],
    };
  }

  const record = input as Record<string, unknown>;
  const errors: ChargeSheetValidationIssue[] = [];

  for (const { field, maxLength } of TEXT_FIELDS) {
    const { present, value } = readField(record, field);
    if (!present) {
      errors.push(makeIssue(field, undefined, `${field} is required.`));
      continue;
    }
    validateTextValue(value, field, maxLength, undefined, errors);
  }

  validateAllowedVerdicts(record, errors);

  for (const field of LIST_FIELD_ORDER) {
    validateListField(record, field, errors);
  }

  for (const key of Object.keys(record)) {
    if (!KNOWN_FIELDS.has(key)) {
      errors.push(makeIssue(key, undefined, `Unknown field "${key}".`));
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, chargeSheet: record as unknown as ChargeSheet };
}
