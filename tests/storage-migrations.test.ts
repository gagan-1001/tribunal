import { afterEach, describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import { MIGRATIONS } from '../server/src/storage/migrations.js';
import { runMigrations } from '../server/src/storage/migrate.js';
import { saveChargeSheet } from '../server/src/storage/repositories/charge-sheets.js';
import { createTestDatabase } from './helpers/database.js';

const databases: Array<Awaited<ReturnType<typeof createTestDatabase>>> = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

describe('database migrations', () => {
  it('applies migrations once and can be run again safely', async () => {
    const db = await createTestDatabase({ migrate: false });
    databases.push(db);

    const first = await runMigrations(db);
    expect(first.applied).toEqual(MIGRATIONS.map((migration) => migration.version));

    const second = await runMigrations(db);
    expect(second.applied).toEqual([]);

    const appliedRows = await db.query<{ version: string }>(
      'SELECT version FROM schema_migrations ORDER BY version',
    );
    expect(appliedRows.rows.map((row) => row.version)).toEqual(
      MIGRATIONS.map((migration) => migration.version),
    );

    const saved = await saveChargeSheet(db, TRB_JS_001_CHARGE_SHEET);
    expect(saved.caseId).toBe('TRB-JS-001');
  });

  it('creates the approved tables with no overall verdict, winner or count columns', async () => {
    const db = await createTestDatabase();
    databases.push(db);

    const tables = await db.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' ORDER BY table_name`,
    );
    expect(tables.rows.map((row) => row.table_name)).toEqual([
      'agent_attempts',
      'charge_sheets',
      'model_call_usage',
      'runs',
      'schema_migrations',
    ]);

    const runColumns = await db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'runs' ORDER BY ordinal_position`,
    );
    expect(runColumns.rows.map((row) => row.column_name)).toEqual([
      'id',
      'charge_sheet_id',
      'is_active',
      'created_at',
      'started_at',
      'completed_at',
    ]);

    const attemptColumns = await db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'agent_attempts' ORDER BY ordinal_position`,
    );
    const attemptColumnNames = attemptColumns.rows.map((row) => row.column_name);
    expect(attemptColumnNames).toContain('input_snapshot');
    expect(attemptColumnNames).toContain('parsed_output');
    for (const forbidden of ['overall_verdict', 'verdict', 'winner', 'winning_verdict', 'majority', 'count']) {
      expect(attemptColumnNames).not.toContain(forbidden);
      expect(runColumns.rows.map((row) => row.column_name)).not.toContain(forbidden);
    }

    const listColumns = await db.query<{ column_name: string; data_type: string }>(
      `SELECT column_name, data_type FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'charge_sheets'
         AND column_name IN ('allowed_verdicts', 'agreed_facts', 'open_questions', 'evidence_rules', 'exclusions')
       ORDER BY column_name`,
    );
    expect(listColumns.rows).toEqual(
      ['agreed_facts', 'allowed_verdicts', 'evidence_rules', 'exclusions', 'open_questions']
        .sort()
        .map((column_name) => ({ column_name, data_type: 'ARRAY' })),
    );
  });

  it('exposes the database migration script', async () => {
    const { readFile } = await import('node:fs/promises');
    const packageJson = JSON.parse(
      await readFile(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { scripts: Record<string, string> };
    expect(packageJson.scripts['db:migrate']).toBeTypeOf('string');
  });
});
