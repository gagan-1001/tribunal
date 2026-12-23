import type { Database } from './database.js';
import { MIGRATIONS, type Migration } from './migrations.js';

export interface MigrationResult {
  readonly applied: readonly string[];
}

const MIGRATION_LOCK_KEY = 'tribunal:schema-migrations';

export async function runMigrations(
  database: Database,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<MigrationResult> {
  return database.transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', [MIGRATION_LOCK_KEY]);
    await tx.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        version text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
    );

    const existing = await tx.query<{ version: string }>('SELECT version FROM schema_migrations');
    const appliedVersions = new Set(existing.rows.map((row) => row.version));
    const applied: string[] = [];

    for (const migration of migrations) {
      if (appliedVersions.has(migration.version)) {
        continue;
      }
      for (const statement of migration.statements) {
        await tx.query(statement);
      }
      await tx.query('INSERT INTO schema_migrations (version) VALUES ($1)', [migration.version]);
      applied.push(migration.version);
    }

    return { applied };
  });
}
