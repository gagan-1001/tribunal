import { PGlite } from '@electric-sql/pglite';
import type { Database, QueryResult, SqlClient } from '../../server/src/storage/database.js';
import { runMigrations } from '../../server/src/storage/migrate.js';

function wrapTransaction(tx: {
  query<T>(query: string, params?: unknown[]): Promise<{ rows: T[] }>;
}): SqlClient {
  return {
    async query<T>(text: string, params?: readonly unknown[]): Promise<QueryResult<T>> {
      const result = await tx.query<T>(text, params === undefined ? undefined : [...params]);
      return { rows: result.rows };
    },
  };
}

class PGliteDatabase implements Database {
  constructor(private readonly pglite: PGlite) {}

  async query<T>(text: string, params?: readonly unknown[]): Promise<QueryResult<T>> {
    const result = await this.pglite.query<T>(text, params === undefined ? undefined : [...params]);
    return { rows: result.rows, rowCount: result.affectedRows ?? null };
  }

  async transaction<T>(callback: (tx: SqlClient) => Promise<T>): Promise<T> {
    return this.pglite.transaction((tx) => callback(wrapTransaction(tx)));
  }

  async close(): Promise<void> {
    await this.pglite.close();
  }
}

export interface TestDatabaseOptions {
  readonly dataDir?: string;
  readonly migrate?: boolean;
}

export async function createTestDatabase(
  options: TestDatabaseOptions = {},
): Promise<Database> {
  const pglite =
    options.dataDir === undefined ? await PGlite.create() : await PGlite.create(options.dataDir);
  const database = new PGliteDatabase(pglite);
  if (options.migrate !== false) {
    await runMigrations(database);
  }
  return database;
}
