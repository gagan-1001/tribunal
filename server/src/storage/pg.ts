import pg from 'pg';
import type { Database, QueryResult, SqlClient } from './database.js';

const { Pool } = pg;

/** Fail instead of hanging when the database cannot be reached. */
export const PG_CONNECTION_TIMEOUT_MS = 15_000;

export interface PoolErrorEmitter {
  on(event: 'error', listener: (error: Error) => void): unknown;
}

export interface CheckedOutPgClient {
  on(event: 'error', listener: (error: Error) => void): unknown;
  removeListener(event: 'error', listener: (error: Error) => void): unknown;
  release(error?: Error | boolean): void;
}

export function redactDatabaseSecrets(text: string, databaseUrl: string): string {
  let redacted = text.split(databaseUrl).join('[redacted]');
  redacted = redacted.replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted]');
  try {
    const parsed = new URL(databaseUrl);
    if (parsed.password !== '') {
      redacted = redacted.split(parsed.password).join('[redacted]');
      try {
        const decoded = decodeURIComponent(parsed.password);
        if (decoded !== parsed.password) {
          redacted = redacted.split(decoded).join('[redacted]');
        }
      } catch {
        // Keep the raw-password redaction when percent-decoding fails.
      }
    }
  } catch {
    // Keep generic URL redaction when the URL cannot be parsed.
  }
  return redacted;
}

export function createPoolErrorHandler(
  databaseUrl: string,
  log: (message: string) => void = (message) => console.error(message),
): (error: Error) => void {
  return (error: Error) => {
    const rawMessage = error instanceof Error ? error.message : String(error);
    log(
      `PostgreSQL pool error (idle connection lost): ${redactDatabaseSecrets(rawMessage, databaseUrl)}`,
    );
  };
}

export function attachPoolErrorHandler(
  pool: PoolErrorEmitter,
  databaseUrl: string,
  log?: (message: string) => void,
): void {
  pool.on('error', createPoolErrorHandler(databaseUrl, log));
}

export function createCheckedOutClientErrorHandler(
  databaseUrl: string,
  onError: (error: Error) => void,
  log: (message: string) => void = (message) => console.error(message),
): (error: Error) => void {
  return (error: Error) => {
    onError(error);
    const rawMessage = error instanceof Error ? error.message : String(error);
    log(
      `PostgreSQL client error (connection lost): ${redactDatabaseSecrets(rawMessage, databaseUrl)}`,
    );
  };
}

export async function withCheckedOutPgClient<T>(
  client: CheckedOutPgClient,
  databaseUrl: string,
  callback: () => Promise<T>,
  log?: (message: string) => void,
): Promise<T> {
  let connectionError: Error | undefined;
  const onError = createCheckedOutClientErrorHandler(
    databaseUrl,
    (error) => {
      connectionError ??= error;
    },
    log,
  );

  client.on('error', onError);
  try {
    return await callback();
  } finally {
    client.removeListener('error', onError);
    client.release(connectionError);
  }
}

export function createPgDatabase(databaseUrl: string): Database {
  const pool = new Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: PG_CONNECTION_TIMEOUT_MS,
  });
  attachPoolErrorHandler(pool, databaseUrl);

  return {
    async query<T>(text: string, params?: readonly unknown[]): Promise<QueryResult<T>> {
      const result = await pool.query(
        text,
        params === undefined ? undefined : [...params],
      );
      return { rows: result.rows as T[], rowCount: result.rowCount };
    },

    async transaction<T>(callback: (tx: SqlClient) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      return withCheckedOutPgClient(client, databaseUrl, async () => {
        try {
          await client.query('BEGIN');
          const tx: SqlClient = {
            async query<U>(
              text: string,
              params?: readonly unknown[],
            ): Promise<QueryResult<U>> {
              const result = await client.query(
                text,
                params === undefined ? undefined : [...params],
              );
              return { rows: result.rows as U[], rowCount: result.rowCount };
            },
          };
          const value = await callback(tx);
          await client.query('COMMIT');
          return value;
        } catch (error) {
          try {
            await client.query('ROLLBACK');
          } catch {
            // The original error is more useful than a failed rollback.
          }
          throw error;
        }
      });
    },

    async close(): Promise<void> {
      await pool.end();
    },
  };
}
