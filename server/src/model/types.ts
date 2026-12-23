import type { InputSnapshot } from '../storage/types.js';

/**
 * A model call either returns the provider's answer text unchanged, with safe
 * metadata, or a typed failure with a plain-language summary and safe details.
 * Nothing here parses or validates the answer: the output validators do that.
 */
export type ModelFailureCode = 'TIMEOUT' | 'RATE_LIMIT' | 'PROVIDER_ERROR' | 'INVALID_RESPONSE';

export interface ModelCallMetadata {
  readonly responseId?: string;
  readonly modelUsed?: string;
  readonly finishReason?: string;
  readonly promptTokens?: number;
  readonly completionTokens?: number;
  readonly totalTokens?: number;
  readonly durationMs: number;
}

export interface ModelAnswer {
  /** Exactly the text returned by the provider; never trimmed or rewritten. */
  readonly text: string;
  readonly metadata: ModelCallMetadata;
}

export interface ModelFailure {
  readonly code: ModelFailureCode;
  readonly summary: string;
  readonly details: Readonly<Record<string, unknown>>;
}

export type ModelCallResult =
  | { readonly ok: true; readonly answer: ModelAnswer }
  | { readonly ok: false; readonly failure: ModelFailure };

/**
 * One call makes exactly one provider request. There is no automatic retry:
 * every retry is a separately recorded attempt in the workflow.
 */
export interface ModelClient {
  call(snapshot: InputSnapshot): Promise<ModelCallResult>;
}

export const MODEL_FAILURE_SUMMARIES: Readonly<Record<ModelFailureCode, string>> = Object.freeze({
  TIMEOUT: 'The model did not answer within the time limit.',
  RATE_LIMIT: 'The model provider is limiting requests right now. Try again later.',
  PROVIDER_ERROR: 'The model provider returned an error.',
  INVALID_RESPONSE: 'The model returned an answer that could not be used.',
});

export function modelFailure(
  code: ModelFailureCode,
  details: Readonly<Record<string, unknown>> = {},
  summary: string = MODEL_FAILURE_SUMMARIES[code],
): ModelFailure {
  return Object.freeze({
    code,
    summary,
    details: Object.freeze({ ...details }),
  });
}
