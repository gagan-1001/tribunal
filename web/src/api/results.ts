// Defensive readers for the validated results stored on completed attempts.
// The server has already validated them; this code only refuses to invent a
// field when the stored shape is unexpected, so a failure never looks like a
// verdict and no text is ever repaired or replaced.
import type { AllowedVerdict } from './types';

export interface StatementView {
  readonly text: string;
  readonly factRefs: readonly number[];
}

export interface AdvocateResultView {
  readonly position: string;
  readonly points: readonly StatementView[];
  readonly objection: string;
  readonly answer: string;
  readonly doubt: string;
  readonly closing: string;
}

export interface JudgeResultView {
  readonly verdict: AllowedVerdict;
  readonly mainPrinciple: string;
  readonly reasons: readonly StatementView[];
  readonly objection: string;
  readonly answer: string;
  readonly doubt: string;
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function asStatements(value: unknown): StatementView[] | null {
  if (!Array.isArray(value)) return null;
  const statements: StatementView[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) return null;
    const text = asText((item as Record<string, unknown>)['text']);
    const refs = (item as Record<string, unknown>)['factRefs'];
    if (text === null || !Array.isArray(refs)) return null;
    if (!refs.every((ref) => typeof ref === 'number' && Number.isInteger(ref) && ref > 0)) {
      return null;
    }
    statements.push({ text, factRefs: refs as number[] });
  }
  return statements;
}

export function parseAdvocateResult(
  value: Readonly<Record<string, unknown>> | null,
): AdvocateResultView | null {
  if (value === null) return null;
  const position = asText(value['position']);
  const points = asStatements(value['points']);
  const objection = asText(value['objection']);
  const answer = asText(value['answer']);
  const doubt = asText(value['doubt']);
  const closing = asText(value['closing']);
  if (
    position === null ||
    points === null ||
    points.length !== 3 ||
    objection === null ||
    answer === null ||
    doubt === null ||
    closing === null
  ) {
    return null;
  }
  return { position, points, objection, answer, doubt, closing };
}

export function parseJudgeResult(
  value: Readonly<Record<string, unknown>> | null,
): JudgeResultView | null {
  if (value === null) return null;
  const verdict = value['verdict'];
  const mainPrinciple = asText(value['mainPrinciple']);
  const reasons = asStatements(value['reasons']);
  const objection = asText(value['objection']);
  const answer = asText(value['answer']);
  const doubt = asText(value['doubt']);
  if (
    // The server validator is the authority on the two allowed verdicts; the
    // browser only displays the stored value and never invents one.
    typeof verdict !== 'string' ||
    verdict.trim() === '' ||
    mainPrinciple === null ||
    reasons === null ||
    reasons.length < 2 ||
    objection === null ||
    answer === null ||
    doubt === null
  ) {
    return null;
  }
  return {
    verdict: verdict as JudgeResultView['verdict'],
    mainPrinciple,
    reasons,
    objection,
    answer,
    doubt,
  };
}
