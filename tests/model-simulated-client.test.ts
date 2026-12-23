import { describe, expect, it } from 'vitest';
import {
  MALFORMED_SIMULATED_ANSWER,
  SimulatedModelClient,
} from '../server/src/model/simulated.js';
import { modelFailure } from '../server/src/model/types.js';
import { makeSnapshot } from './helpers/fixtures.js';

describe('SimulatedModelClient', () => {
  it('records every request in order', async () => {
    const client = new SimulatedModelClient([
      { kind: 'success', text: 'first answer' },
      { kind: 'success', text: 'second answer' },
    ]);
    const first = makeSnapshot('jon-snow', 'first request sentinel');
    const second = makeSnapshot('judge-a', 'second request sentinel');

    await client.call(first);
    await client.call(second);

    expect(client.requests).toHaveLength(2);
    expect(client.requests[0]).toBe(first);
    expect(client.requests[1]).toBe(second);
  });

  it('returns a scripted success with metadata', async () => {
    const client = new SimulatedModelClient([
      {
        kind: 'success',
        text: '{"position":"sentinel"}',
        metadata: { modelUsed: 'simulated/model', finishReason: 'stop', totalTokens: 12 },
      },
    ]);

    const result = await client.call(makeSnapshot('jon-snow', 'input'));

    expect(result).toEqual({
      ok: true,
      answer: {
        text: '{"position":"sentinel"}',
        metadata: { modelUsed: 'simulated/model', finishReason: 'stop', totalTokens: 12, durationMs: 0 },
      },
    });
  });

  it('returns a scripted failure unchanged', async () => {
    const failure = modelFailure('RATE_LIMIT', { httpStatus: 429 });
    const client = new SimulatedModelClient([{ kind: 'failure', failure }]);

    const result = await client.call(makeSnapshot('jon-snow', 'input'));

    expect(result).toEqual({ ok: false, failure });
  });

  it('returns a scripted timeout as a TIMEOUT failure', async () => {
    const client = new SimulatedModelClient([{ kind: 'timeout' }]);

    const result = await client.call(makeSnapshot('jon-snow', 'input'));

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.failure.code).toBe('TIMEOUT');
    expect(result.failure.summary).toBe('The model did not answer within the time limit.');
  });

  it('returns a scripted malformed answer as raw text for the validators to reject', async () => {
    const client = new SimulatedModelClient([{ kind: 'malformed' }]);

    const result = await client.call(makeSnapshot('jon-snow', 'input'));

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.answer.text).toBe(MALFORMED_SIMULATED_ANSWER);
    expect(() => JSON.parse(result.answer.text) as unknown).toThrow();
  });

  it('can enqueue replies after construction', async () => {
    const client = new SimulatedModelClient();
    client.enqueue({ kind: 'malformed', text: 'custom malformed text' });

    const result = await client.call(makeSnapshot('jon-snow', 'input'));

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.answer.text).toBe('custom malformed text');
    }
  });

  it('fails clearly when the script has no reply left', async () => {
    const client = new SimulatedModelClient([{ kind: 'success', text: 'only answer' }]);
    await client.call(makeSnapshot('jon-snow', 'input'));

    await expect(client.call(makeSnapshot('judge-a', 'second input'))).rejects.toThrow(
      'Simulated model client has no scripted reply for call 2.',
    );
    expect(client.requests).toHaveLength(2);
  });
});
