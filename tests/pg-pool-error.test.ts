import { describe, expect, it } from 'vitest';
import {
  attachPoolErrorHandler,
  withCheckedOutPgClient,
} from '../server/src/storage/pg.js';

class FakePool {
  private listeners: Array<(error: Error) => void> = [];

  on(event: 'error', listener: (error: Error) => void): this {
    if (event === 'error') {
      this.listeners.push(listener);
    }
    return this;
  }

  emitError(error: Error): void {
    for (const listener of this.listeners) {
      listener(error);
    }
  }
}

class FakeCheckedOutClient {
  private errorListeners: Array<(error: Error) => void> = [];
  readonly releaseCalls: Array<Error | boolean | undefined> = [];

  on(event: 'error', listener: (error: Error) => void): this {
    if (event === 'error') {
      this.errorListeners.push(listener);
    }
    return this;
  }

  removeListener(event: 'error', listener: (error: Error) => void): this {
    if (event === 'error') {
      this.errorListeners = this.errorListeners.filter((current) => current !== listener);
    }
    return this;
  }

  errorListenerCount(): number {
    return this.errorListeners.length;
  }

  emitError(error: Error): void {
    for (const listener of this.errorListeners) {
      listener(error);
    }
  }

  release(error?: Error | boolean): void {
    this.releaseCalls.push(error);
  }
}

describe('PostgreSQL pool error handler', () => {
  it('handles an idle connection error without crashing and never logs the connection string', () => {
    const databaseUrl =
      'postgresql://tribunal_user:pool-error-sentinel-password@localhost:5432/tribunal';
    const pool = new FakePool();
    const messages: string[] = [];
    attachPoolErrorHandler(pool, databaseUrl, (message) => messages.push(message));

    expect(() =>
      pool.emitError(
        new Error(`Connection terminated for ${databaseUrl} with password pool-error-sentinel-password`),
      ),
    ).not.toThrow();

    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('PostgreSQL pool error (idle connection lost)');
    expect(messages[0]).not.toContain(databaseUrl);
    expect(messages[0]).not.toContain('pool-error-sentinel-password');
    expect(messages[0]).not.toContain('postgresql://');
  });

  it('logs a safe message even when the connection string is not present in the error', () => {
    const databaseUrl =
      'postgresql://tribunal_user:placeholder_password@localhost:5432/tribunal';
    const pool = new FakePool();
    const messages: string[] = [];
    attachPoolErrorHandler(pool, databaseUrl, (message) => messages.push(message));

    pool.emitError(new Error('Connection terminated unexpectedly'));

    expect(messages).toEqual([
      'PostgreSQL pool error (idle connection lost): Connection terminated unexpectedly',
    ]);
  });

  it('attaches an error listener while a transaction client is checked out and removes it on release', async () => {
    const databaseUrl =
      'postgresql://tribunal_user:checked-out-placeholder-password@localhost:5432/tribunal';
    const client = new FakeCheckedOutClient();
    const messages: string[] = [];
    let listenersDuringOperation = 0;

    const result = await withCheckedOutPgClient(
      client,
      databaseUrl,
      async () => {
        listenersDuringOperation = client.errorListenerCount();
        return 'transaction-result';
      },
      (message) => messages.push(message),
    );

    expect(result).toBe('transaction-result');
    expect(listenersDuringOperation).toBe(1);
    expect(client.errorListenerCount()).toBe(0);
    expect(client.releaseCalls).toEqual([undefined]);
    expect(messages).toEqual([]);
  });

  it('logs a redacted checked-out client error and passes it to release to discard the broken client', async () => {
    const databaseUrl =
      'postgresql://tribunal_user:checked-out-sentinel-password@localhost:5432/tribunal';
    const client = new FakeCheckedOutClient();
    const messages: string[] = [];
    const connectionError = new Error(
      `Connection terminated for ${databaseUrl} with password checked-out-sentinel-password`,
    );

    const result = await withCheckedOutPgClient(
      client,
      databaseUrl,
      async () => {
        expect(() => client.emitError(connectionError)).not.toThrow();
        throw new Error('transaction interrupted');
      },
      (message) => messages.push(message),
    ).catch((error: unknown) => error);

    expect(result).toBeInstanceOf(Error);
    expect((result as Error).message).toBe('transaction interrupted');
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('PostgreSQL client error (connection lost)');
    expect(messages[0]).not.toContain(databaseUrl);
    expect(messages[0]).not.toContain('checked-out-sentinel-password');
    expect(messages[0]).not.toContain('postgresql://');
    expect(client.errorListenerCount()).toBe(0);
    expect(client.releaseCalls).toEqual([connectionError]);
  });
});
