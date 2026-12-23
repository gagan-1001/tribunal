import type { InputSnapshot } from '../storage/types.js';
import { OPENROUTER_CHAT_COMPLETIONS_URL } from './settings.js';
import {
  modelFailure,
  type ModelCallMetadata,
  type ModelCallResult,
  type ModelClient,
  type ModelFailureCode,
} from './types.js';

export interface OpenRouterClientOptions {
  readonly apiKey: string;
  readonly timeoutMs: number;
  /** Injected in tests so no test can reach the real network. */
  readonly fetchImpl?: typeof fetch;
}

const REDACTED = '[redacted]';
const MAX_PROVIDER_TEXT_LENGTH = 300;
const GENERIC_OPENROUTER_KEY = /sk-or-[A-Za-z0-9._-]+/g;

/**
 * Removes the configured key, and anything that looks like an OpenRouter key,
 * from text that came from the provider or the network layer.
 */
export function redactApiKey(text: string, apiKey: string): string {
  let redacted = text;
  if (apiKey !== '') {
    redacted = redacted.split(apiKey).join(REDACTED);
  }
  return redacted.replace(GENERIC_OPENROUTER_KEY, REDACTED);
}

function safeProviderText(text: string, apiKey: string): string {
  const redacted = redactApiKey(text, apiKey);
  return redacted.length > MAX_PROVIDER_TEXT_LENGTH
    ? `${redacted.slice(0, MAX_PROVIDER_TEXT_LENGTH)}…`
    : redacted;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTokenCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

interface ProviderErrorInfo {
  readonly providerName?: string;
  readonly raw?: unknown;
  readonly type?: string;
  readonly code?: string | number;
  readonly message?: string;
}

function providerErrorInfo(value: unknown): ProviderErrorInfo {
  if (!isRecord(value)) {
    return {};
  }
  const info: {
    providerName?: string;
    raw?: unknown;
    type?: string;
    code?: string | number;
    message?: string;
  } = {};
  if (isRecord(value.metadata)) {
    if (typeof value.metadata.provider_name === 'string') {
      info.providerName = value.metadata.provider_name;
    }
    if (value.metadata.raw !== undefined) {
      info.raw = value.metadata.raw;
    }
  }
  if (typeof value.type === 'string') {
    info.type = value.type;
  }
  if (typeof value.code === 'string' || typeof value.code === 'number') {
    info.code = value.code;
  }
  if (typeof value.message === 'string') {
    info.message = value.message;
  }
  return info;
}

type MutableMetadata = {
  -readonly [Key in keyof ModelCallMetadata]: ModelCallMetadata[Key];
};

function elapsedMs(startedAt: number): number {
  return Math.max(0, Math.round(performance.now() - startedAt));
}

export class OpenRouterClient implements ModelClient {
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OpenRouterClientOptions) {
    if (options.apiKey.trim() === '') {
      throw new Error('OpenRouterClient requires a non-empty API key.');
    }
    if (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs <= 0) {
      throw new Error('OpenRouterClient requires a positive timeout in milliseconds.');
    }
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  private buildRequestBody(snapshot: InputSnapshot): Record<string, unknown> {
    const title = snapshot.responseSchema.title;
    const schemaName = typeof title === 'string' && title !== '' ? title : 'TribunalOutput';

    return {
      ...snapshot.generationSettings,
      model: snapshot.modelId,
      messages: snapshot.messages,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: schemaName,
          strict: true,
          schema: snapshot.responseSchema,
        },
      },
      provider: { require_parameters: true },
    };
  }

  private failure(
    code: ModelFailureCode,
    details: Record<string, unknown>,
    summary?: string,
  ): ModelCallResult {
    return { ok: false, failure: modelFailure(code, details, summary) };
  }

  private invalid(
    summary: string,
    httpStatus: number,
    durationMs: number,
    details: Record<string, unknown> = {},
  ): ModelCallResult {
    return this.failure('INVALID_RESPONSE', { httpStatus, ...details, durationMs }, summary);
  }

  private providerErrorDetails(
    httpStatus: number | undefined,
    error: unknown,
    durationMs: number,
  ): Record<string, unknown> {
    const details: Record<string, unknown> = { durationMs };
    if (httpStatus !== undefined) {
      details.httpStatus = httpStatus;
    }
    const info = providerErrorInfo(error);
    if (info.providerName !== undefined) {
      details.providerErrorName = safeProviderText(info.providerName, this.apiKey);
    }
    if (info.raw !== undefined) {
      const rawText =
        typeof info.raw === 'string' ? info.raw : (JSON.stringify(info.raw) ?? String(info.raw));
      details.providerErrorText = safeProviderText(rawText, this.apiKey);
    }
    if (info.type !== undefined) {
      details.providerErrorType = redactApiKey(info.type, this.apiKey);
    }
    if (info.code !== undefined) {
      details.providerErrorCode =
        typeof info.code === 'string' ? redactApiKey(info.code, this.apiKey) : info.code;
    }
    if (info.message !== undefined) {
      details.providerErrorMessage = safeProviderText(info.message, this.apiKey);
    }
    return details;
  }

  private interpretResponse(
    status: number,
    responseOk: boolean,
    rawBody: string,
    durationMs: number,
  ): ModelCallResult {
    let parsed: unknown;
    let parseFailed = false;
    try {
      parsed = JSON.parse(rawBody) as unknown;
    } catch {
      parseFailed = true;
    }

    if (!responseOk) {
      const bodyError = isRecord(parsed) ? parsed.error : undefined;
      const info = providerErrorInfo(bodyError);
      const code: ModelFailureCode =
        status === 429 || info.code === 429 ? 'RATE_LIMIT' : 'PROVIDER_ERROR';
      return this.failure(code, this.providerErrorDetails(status, bodyError, durationMs));
    }

    if (parseFailed) {
      return this.invalid(
        'The model provider returned a response that was not valid JSON.',
        status,
        durationMs,
      );
    }
    if (!isRecord(parsed)) {
      return this.invalid('The model provider returned an unreadable response.', status, durationMs);
    }

    if (parsed.error !== undefined && parsed.error !== null) {
      const info = providerErrorInfo(parsed.error);
      const code: ModelFailureCode = info.code === 429 ? 'RATE_LIMIT' : 'PROVIDER_ERROR';
      return this.failure(code, this.providerErrorDetails(status, parsed.error, durationMs));
    }

    const choices = parsed.choices;
    if (!Array.isArray(choices) || choices.length === 0) {
      return this.invalid('The model provider returned no answer choices.', status, durationMs);
    }
    const choice = choices[0];
    if (!isRecord(choice)) {
      return this.invalid('The model provider returned an unreadable answer choice.', status, durationMs);
    }

    const finishReason = typeof choice.finish_reason === 'string' ? choice.finish_reason : undefined;
    const responseId = typeof parsed.id === 'string' && parsed.id !== '' ? parsed.id : undefined;
    const modelUsed = typeof parsed.model === 'string' && parsed.model !== '' ? parsed.model : undefined;
    const baseDetails: Record<string, unknown> = {};
    if (finishReason !== undefined) {
      baseDetails.finishReason = finishReason;
    }
    if (responseId !== undefined) {
      baseDetails.responseId = responseId;
    }
    if (modelUsed !== undefined) {
      baseDetails.modelUsed = modelUsed;
    }

    if (choice.error !== undefined && choice.error !== null) {
      const info = providerErrorInfo(choice.error);
      const code: ModelFailureCode = info.code === 429 ? 'RATE_LIMIT' : 'PROVIDER_ERROR';
      return this.failure(code, {
        ...this.providerErrorDetails(status, choice.error, durationMs),
        ...baseDetails,
      });
    }

    const message = isRecord(choice.message) ? choice.message : undefined;
    if (typeof message?.refusal === 'string' && message.refusal.trim() !== '') {
      return this.invalid('The model refused to answer.', status, durationMs, baseDetails);
    }
    if (finishReason === 'error') {
      return this.failure(
        'PROVIDER_ERROR',
        { httpStatus: status, ...baseDetails, durationMs },
        'The model provider reported an error while generating the answer.',
      );
    }
    if (finishReason === 'content_filter') {
      return this.invalid(
        "The model answer was blocked by the provider's content filter.",
        status,
        durationMs,
        baseDetails,
      );
    }
    if (finishReason === 'length') {
      return this.invalid(
        'The model answer was cut off by the length limit.',
        status,
        durationMs,
        baseDetails,
      );
    }

    const content = message?.content;
    if (typeof content !== 'string' || content.trim() === '') {
      return this.invalid('The model returned an empty answer.', status, durationMs, baseDetails);
    }

    const metadata: MutableMetadata = { durationMs };
    if (responseId !== undefined) {
      metadata.responseId = responseId;
    }
    if (modelUsed !== undefined) {
      metadata.modelUsed = modelUsed;
    }
    if (finishReason !== undefined) {
      metadata.finishReason = finishReason;
    }
    const usage = isRecord(parsed.usage) ? parsed.usage : undefined;
    if (usage !== undefined) {
      if (isTokenCount(usage.prompt_tokens)) {
        metadata.promptTokens = usage.prompt_tokens;
      }
      if (isTokenCount(usage.completion_tokens)) {
        metadata.completionTokens = usage.completion_tokens;
      }
      if (isTokenCount(usage.total_tokens)) {
        metadata.totalTokens = usage.total_tokens;
      }
    }

    return { ok: true, answer: { text: content, metadata } };
  }

  async call(snapshot: InputSnapshot): Promise<ModelCallResult> {
    const startedAt = performance.now();
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);

    try {
      const response = await this.fetchImpl(OPENROUTER_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(this.buildRequestBody(snapshot)),
        signal: controller.signal,
      });
      const rawBody = await response.text();
      return this.interpretResponse(response.status, response.ok, rawBody, elapsedMs(startedAt));
    } catch (error) {
      const durationMs = elapsedMs(startedAt);
      if (timedOut || isAbortError(error)) {
        return this.failure('TIMEOUT', { durationMs });
      }
      const message = error instanceof Error ? error.message : 'The request failed.';
      return this.failure('PROVIDER_ERROR', {
        durationMs,
        providerErrorMessage: safeProviderText(message, this.apiKey),
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
