import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenRouterClient, redactApiKey } from '../server/src/model/openrouter.js';
import {
  MODEL_GENERATION_SETTINGS,
  OPENROUTER_CHAT_COMPLETIONS_URL,
} from '../server/src/model/settings.js';
import type {
  ModelAnswer,
  ModelCallResult,
  ModelFailure,
} from '../server/src/model/types.js';
import type { InputSnapshot } from '../server/src/storage/types.js';

const FAKE_API_KEY = 'sk-or-v1-test-SECRET-key-7f3a';
const TIMEOUT_MS = 5_000;

const SNAPSHOT: InputSnapshot = Object.freeze({
  modelId: 'z-ai/glm-5.3:free',
  profileId: 'jon-snow',
  chargeSheetId: 'TRB-JS-001',
  messages: Object.freeze([
    { role: 'system', content: 'system sentinel' },
    { role: 'user', content: 'user sentinel' },
  ]),
  responseSchema: Object.freeze({ title: 'AdvocateOutput', type: 'object' }),
  generationSettings: Object.freeze({ temperature: 0.25, top_p: 0.9 }),
});

interface CapturedRequest {
  readonly url: string;
  readonly init: RequestInit;
}

function capture(
  handler: (request: CapturedRequest) => Promise<Response> | Response,
): { requests: CapturedRequest[]; fetchImpl: typeof fetch } {
  const requests: CapturedRequest[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const request = { url: String(input), init: init ?? {} };
    requests.push(request);
    return handler(request);
  };
  return { requests, fetchImpl };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function successBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'generation-123',
    model: 'z-ai/glm-5.3:free',
    choices: [
      {
        message: { role: 'assistant', content: '{"position":"kept exactly"}' },
        finish_reason: 'stop',
      },
    ],
    usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
    ...overrides,
  };
}

function expectSuccess(result: ModelCallResult): ModelAnswer {
  if (!result.ok) {
    throw new Error(
      `Expected a successful model call, received ${result.failure.code}: ${result.failure.summary}`,
    );
  }
  return result.answer;
}

function expectFailure(result: ModelCallResult): ModelFailure {
  if (result.ok) {
    throw new Error('Expected a failed model call, received a successful answer.');
  }
  return result.failure;
}

let globalFetch: ReturnType<typeof vi.fn>;

beforeEach(() => {
  globalFetch = vi.fn(() => {
    throw new Error('A real network call was attempted in a test.');
  });
  vi.stubGlobal('fetch', globalFetch);
});

afterEach(() => {
  expect(globalFetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('OpenRouterClient', () => {
  it('returns the answer text unchanged with safe metadata', async () => {
    const text = '  {"position":"kept exactly"}\n';
    const { requests, fetchImpl } = capture(() =>
      jsonResponse(
        successBody({
          choices: [
            { message: { role: 'assistant', content: text }, finish_reason: 'stop' },
          ],
        }),
      ),
    );
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const answer = expectSuccess(await client.call(SNAPSHOT));

    expect(answer.text).toBe(text);
    expect(answer.metadata).toMatchObject({
      responseId: 'generation-123',
      modelUsed: 'z-ai/glm-5.3:free',
      finishReason: 'stop',
      promptTokens: 100,
      completionTokens: 20,
      totalTokens: 120,
    });
    expect(typeof answer.metadata.durationMs).toBe('number');
    expect(answer.metadata.durationMs).toBeGreaterThanOrEqual(0);
    expect(requests).toHaveLength(1);
  });

  it('sends exactly the snapshot model, messages, schema and generation settings', async () => {
    const { requests, fetchImpl } = capture(() => jsonResponse(successBody()));
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    expectSuccess(await client.call(SNAPSHOT));

    expect(requests).toHaveLength(1);
    const request = requests[0]!;
    expect(request.url).toBe(OPENROUTER_CHAT_COMPLETIONS_URL);
    expect(request.init.method).toBe('POST');

    const headers = new Headers(request.init.headers);
    expect(headers.get('authorization')).toBe(`Bearer ${FAKE_API_KEY}`);
    expect(headers.get('content-type')).toBe('application/json');

    expect(JSON.parse(String(request.init.body))).toEqual({
      model: SNAPSHOT.modelId,
      messages: SNAPSHOT.messages,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'AdvocateOutput',
          strict: true,
          schema: SNAPSHOT.responseSchema,
        },
      },
      provider: { require_parameters: true },
      temperature: 0.25,
      top_p: 0.9,
    });
  });

  it('records a different model returned by the provider', async () => {
    const { fetchImpl } = capture(() =>
      jsonResponse(successBody({ model: 'some-other/model-returned' })),
    );
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const answer = expectSuccess(await client.call(SNAPSHOT));

    expect(answer.metadata.modelUsed).toBe('some-other/model-returned');
    expect(answer.metadata.modelUsed).not.toBe(SNAPSHOT.modelId);
  });

  it('times out when the body stalls after the headers and aborts the request', async () => {
    const { requests, fetchImpl } = capture(({ init }) => {
      const signal = init.signal;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          if (!(signal instanceof AbortSignal)) {
            controller.error(new Error('The client did not send an abort signal.'));
            return;
          }
          const abort = () => controller.error(new DOMException('Aborted', 'AbortError'));
          if (signal.aborted) {
            abort();
            return;
          }
          signal.addEventListener('abort', abort, { once: true });
        },
      });
      return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: 50, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('TIMEOUT');
    expect(failure.summary).toBe('The model did not answer within the time limit.');
    expect(requests).toHaveLength(1);
  });

  it('reports HTTP 429 as RATE_LIMIT and does not retry', async () => {
    const { requests, fetchImpl } = capture(() =>
      jsonResponse({ error: { message: 'Rate limit exceeded', code: 429 } }, 429),
    );
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('RATE_LIMIT');
    expect(failure.details.httpStatus).toBe(429);
    expect(requests).toHaveLength(1);
  });

  it('reports an HTTP provider error as PROVIDER_ERROR with one request', async () => {
    const { requests, fetchImpl } = capture(() =>
      jsonResponse({ error: { message: 'upstream failed', type: 'provider_error' } }, 500),
    );
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('PROVIDER_ERROR');
    expect(failure.summary).toBe('The model provider returned an error.');
    expect(failure.details.httpStatus).toBe(500);
    expect(requests).toHaveLength(1);
  });

  it('reports a non-JSON error body as PROVIDER_ERROR by status', async () => {
    const { fetchImpl } = capture(() => new Response('<html>bad gateway</html>', { status: 502 }));
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('PROVIDER_ERROR');
    expect(failure.details.httpStatus).toBe(502);
  });

  it('treats a network rejection as PROVIDER_ERROR without leaking the key', async () => {
    const fetchImpl: typeof fetch = async () => {
      throw new Error(`connect failed while using ${FAKE_API_KEY}`);
    };
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('PROVIDER_ERROR');
    expect(JSON.stringify(failure)).not.toContain(FAKE_API_KEY);
    expect(JSON.stringify(failure)).toContain('[redacted]');
  });

  it('never lets a key repeated in a provider error reach the result or a log', async () => {
    const consoleSpies = [
      vi.spyOn(console, 'log').mockImplementation(() => undefined),
      vi.spyOn(console, 'warn').mockImplementation(() => undefined),
      vi.spyOn(console, 'error').mockImplementation(() => undefined),
    ];
    const repeated = `Invalid API key ${FAKE_API_KEY}; the key ${FAKE_API_KEY} is not allowed.`;
    const { fetchImpl } = capture(() =>
      jsonResponse({ error: { message: repeated, type: 'authentication_error', code: 401 } }, 401),
    );
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    const serialized = JSON.stringify(failure);
    expect(serialized).not.toContain(FAKE_API_KEY);
    expect(serialized).toContain('[redacted]');
    for (const spy of consoleSpies) {
      expect(spy).not.toHaveBeenCalled();
    }
  });

  it('keeps the provider name and raw error text from error.metadata', async () => {
    const { fetchImpl } = capture(() =>
      jsonResponse(
        {
          error: {
            code: 400,
            message: 'Provider returned error',
            metadata: {
              provider_name: 'Alibaba',
              raw: '{"error":{"message":"some keyword is not supported"}}',
            },
          },
        },
        400,
      ),
    );
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('PROVIDER_ERROR');
    expect(failure.details.providerErrorName).toBe('Alibaba');
    expect(failure.details.providerErrorText).toBe(
      '{"error":{"message":"some keyword is not supported"}}',
    );
  });

  it('keeps a shortened, redacted provider name and raw error text', async () => {
    const longName = `Alibaba ${FAKE_API_KEY} ${'n'.repeat(400)}`;
    const longText = `Unimplemented keys: ["uniqueItems"] ${FAKE_API_KEY} ${'x'.repeat(400)}`;
    const { fetchImpl } = capture(() =>
      jsonResponse(
        {
          error: {
            message: 'Provider returned error',
            metadata: { provider_name: longName, raw: longText },
            type: 'invalid_request_error',
            code: 400,
          },
        },
        400,
      ),
    );
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('PROVIDER_ERROR');
    const name = failure.details.providerErrorName;
    expect(typeof name).toBe('string');
    expect(name as string).toContain('Alibaba');
    expect(name as string).toContain('[redacted]');
    expect(name as string).not.toContain(FAKE_API_KEY);
    expect((name as string).length).toBeLessThanOrEqual(301);

    const text = failure.details.providerErrorText;
    expect(typeof text).toBe('string');
    expect(text as string).toContain('Unimplemented keys: ["uniqueItems"]');
    expect(text as string).toContain('[redacted]');
    expect(text as string).not.toContain(FAKE_API_KEY);
    expect((text as string).length).toBeLessThanOrEqual(301);
  });

  it('treats an error object in a 200 body as PROVIDER_ERROR', async () => {
    const { fetchImpl } = capture(() =>
      jsonResponse({ error: { message: 'upstream exploded', type: 'provider_error' } }),
    );
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('PROVIDER_ERROR');
    expect(failure.details.providerErrorMessage).toBe('upstream exploded');
  });

  it('treats a null error in the body as absent', async () => {
    const { fetchImpl } = capture(() => jsonResponse(successBody({ error: null })));
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const answer = expectSuccess(await client.call(SNAPSHOT));

    expect(answer.text).toBe('{"position":"kept exactly"}');
  });

  it('treats a null error in the choice as absent', async () => {
    const { fetchImpl } = capture(() =>
      jsonResponse({
        choices: [
          {
            error: null,
            message: { role: 'assistant', content: 'choice text kept' },
            finish_reason: 'stop',
          },
        ],
      }),
    );
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const answer = expectSuccess(await client.call(SNAPSHOT));

    expect(answer.text).toBe('choice text kept');
  });

  it('still treats a non-null error value as a failure', async () => {
    const bodyError = capture(() => jsonResponse({ error: 'upstream failed' }));
    const bodyClient = new OpenRouterClient({
      apiKey: FAKE_API_KEY,
      timeoutMs: TIMEOUT_MS,
      fetchImpl: bodyError.fetchImpl,
    });
    expect(expectFailure(await bodyClient.call(SNAPSHOT)).code).toBe('PROVIDER_ERROR');

    const choiceError = capture(() =>
      jsonResponse({ choices: [{ error: 'choice failed', message: { content: 'text' } }] }),
    );
    const choiceClient = new OpenRouterClient({
      apiKey: FAKE_API_KEY,
      timeoutMs: TIMEOUT_MS,
      fetchImpl: choiceError.fetchImpl,
    });
    expect(expectFailure(await choiceClient.call(SNAPSHOT)).code).toBe('PROVIDER_ERROR');
  });

  it('treats finish_reason "error" with text present as PROVIDER_ERROR', async () => {
    const { fetchImpl } = capture(() =>
      jsonResponse({
        choices: [
          { message: { role: 'assistant', content: 'partial text' }, finish_reason: 'error' },
        ],
      }),
    );
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('PROVIDER_ERROR');
    expect(failure.summary).toBe('The model provider reported an error while generating the answer.');
  });

  it('treats finish_reason "content_filter" with text present as INVALID_RESPONSE', async () => {
    const { fetchImpl } = capture(() =>
      jsonResponse({
        choices: [
          {
            message: { role: 'assistant', content: 'filtered text' },
            finish_reason: 'content_filter',
          },
        ],
      }),
    );
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('INVALID_RESPONSE');
    expect(failure.summary).toBe("The model answer was blocked by the provider's content filter.");
  });

  it('sends the documented output limit in the request body', async () => {
    const { requests, fetchImpl } = capture(() => jsonResponse(successBody()));
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    expectSuccess(
      await client.call({ ...SNAPSHOT, generationSettings: MODEL_GENERATION_SETTINGS }),
    );

    const body = JSON.parse(String(requests[0]!.init.body)) as Record<string, unknown>;
    expect(body.max_tokens).toBe(16000);
    expect(body.temperature).toBe(0);
  });

  it('treats an error inside the choice as PROVIDER_ERROR', async () => {
    const { fetchImpl } = capture(() =>
      jsonResponse({
        choices: [
          {
            error: {
              message: 'choice failed',
              code: 500,
              metadata: {
                provider_name: 'Alibaba',
                raw: { error: { message: 'some keyword is not supported' } },
              },
            },
          },
        ],
      }),
    );
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('PROVIDER_ERROR');
    expect(failure.details.providerErrorMessage).toBe('choice failed');
    expect(failure.details.providerErrorName).toBe('Alibaba');
    expect(failure.details.providerErrorText).toBe(
      '{"error":{"message":"some keyword is not supported"}}',
    );
  });

  it('treats malformed JSON with HTTP 200 as INVALID_RESPONSE', async () => {
    const { fetchImpl } = capture(() => new Response('{"id": ', { status: 200 }));
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('INVALID_RESPONSE');
    expect(failure.summary).toBe('The model provider returned a response that was not valid JSON.');
  });

  it('treats no choices as INVALID_RESPONSE', async () => {
    const { fetchImpl } = capture(() => jsonResponse({ id: 'x', model: 'm', choices: [] }));
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('INVALID_RESPONSE');
    expect(failure.summary).toBe('The model provider returned no answer choices.');
  });

  it('treats empty content as INVALID_RESPONSE', async () => {
    const { fetchImpl } = capture(() =>
      jsonResponse({
        choices: [{ message: { role: 'assistant', content: '' }, finish_reason: 'stop' }],
      }),
    );
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('INVALID_RESPONSE');
    expect(failure.summary).toBe('The model returned an empty answer.');
  });

  it('treats a refusal as INVALID_RESPONSE', async () => {
    const { fetchImpl } = capture(() =>
      jsonResponse({
        choices: [
          {
            message: { role: 'assistant', content: '', refusal: 'I cannot help with that.' },
            finish_reason: 'stop',
          },
        ],
      }),
    );
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('INVALID_RESPONSE');
    expect(failure.summary).toBe('The model refused to answer.');
  });

  it('treats an answer cut off by the length limit as INVALID_RESPONSE', async () => {
    const { fetchImpl } = capture(() =>
      jsonResponse({
        choices: [
          { message: { role: 'assistant', content: 'partial answer' }, finish_reason: 'length' },
        ],
      }),
    );
    const client = new OpenRouterClient({ apiKey: FAKE_API_KEY, timeoutMs: TIMEOUT_MS, fetchImpl });

    const failure = expectFailure(await client.call(SNAPSHOT));

    expect(failure.code).toBe('INVALID_RESPONSE');
    expect(failure.summary).toBe('The model answer was cut off by the length limit.');
    expect(failure.details.finishReason).toBe('length');
  });

  it('redacts the configured key and any OpenRouter-shaped key', () => {
    const text = `full ${FAKE_API_KEY} truncated sk-or-v1-abc123`;
    const redacted = redactApiKey(text, FAKE_API_KEY);
    expect(redacted).not.toContain(FAKE_API_KEY);
    expect(redacted).not.toContain('sk-or-v1-abc123');
    expect(redacted).toContain('[redacted]');
  });
});
