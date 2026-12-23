import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DATABASE_RETRY_WAITS_MS,
  isTemporaryConnectionError,
  withDatabaseRetry,
} from '../server/src/workflow/database-retry.js';
import { connectionError, constraintError } from './helpers/workflow.js';

describe('withDatabaseRetry', () => {
  it('repeats a temporary connection error with the configured increasing waits', async () => {
    const waits: number[] = [];
    let calls = 0;
    const result = await withDatabaseRetry(
      async () => {
        calls += 1;
        if (calls < 3) throw connectionError();
        return 'saved';
      },
      {
        waitsMs: [5, 7],
        sleep: async (ms) => {
          waits.push(ms);
        },
      },
    );

    expect(result).toBe('saved');
    expect(calls).toBe(3);
    expect(waits).toEqual([5, 7]);
  });

  it('does not repeat a constraint or other permanent error', async () => {
    let calls = 0;
    const permanent = constraintError();
    await expect(
      withDatabaseRetry(
        async () => {
          calls += 1;
          throw permanent;
        },
        { waitsMs: [1, 1], sleep: async () => undefined },
      ),
    ).rejects.toBe(permanent);
    expect(calls).toBe(1);
  });

  it('throws the last connection error after the waits are exhausted', async () => {
    let calls = 0;
    await expect(
      withDatabaseRetry(
        async () => {
          calls += 1;
          throw connectionError();
        },
        { waitsMs: [1, 2], sleep: async () => undefined },
      ),
    ).rejects.toMatchObject({ code: 'ECONNRESET' });
    expect(calls).toBe(3);
  });

  it('uses increasing default waits totalling about 20 seconds', () => {
    const total = DEFAULT_DATABASE_RETRY_WAITS_MS.reduce((sum, wait) => sum + wait, 0);
    expect(total).toBe(20_000);
    for (let index = 1; index < DEFAULT_DATABASE_RETRY_WAITS_MS.length; index += 1) {
      expect(DEFAULT_DATABASE_RETRY_WAITS_MS[index]!).toBeGreaterThan(
        DEFAULT_DATABASE_RETRY_WAITS_MS[index - 1]!,
      );
    }
  });

  it('recognises connection errors but not constraint errors', () => {
    expect(isTemporaryConnectionError(Object.assign(new Error('x'), { code: '08006' }))).toBe(
      true,
    );
    expect(isTemporaryConnectionError(Object.assign(new Error('x'), { code: '57P01' }))).toBe(
      true,
    );
    expect(isTemporaryConnectionError(connectionError())).toBe(true);
    expect(isTemporaryConnectionError(constraintError())).toBe(false);
    expect(isTemporaryConnectionError(new Error('ordinary bug'))).toBe(false);
  });
});
