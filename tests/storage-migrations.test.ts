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

  it('adds migration 0002 to a database that already has 0001 and saved runs', async () => {
    const db = await createTestDatabase({ migrate: false });
    databases.push(db);

    const first = await runMigrations(db, [MIGRATIONS[0]!]);
    expect(first.applied).toEqual(['0001_initial_storage']);

    const chargeSheet = await saveChargeSheet(db, TRB_JS_001_CHARGE_SHEET);
    // The deployed code inserts a run without naming a version.
    const oldRun = await db.query<{ id: string }>(
      `INSERT INTO runs (charge_sheet_id) VALUES ($1) RETURNING id`,
      [chargeSheet.id],
    );
    const oldRunId = oldRun.rows[0]!.id;
    const oldAttempt = await db.query<{ id: string }>(
      `INSERT INTO agent_attempts (run_id, agent_key, stage, attempt_number, status, input_snapshot)
       VALUES ($1, 'jon-snow', 'ADVOCATE', 1, 'PENDING', '{"modelId":"old/model"}'::jsonb)
       RETURNING id`,
      [oldRunId],
    );

    const second = await runMigrations(db);
    expect(second.applied).toEqual(['0002_run_version']);

    const existing = await db.query<{ version: number }>(
      'SELECT version FROM runs WHERE id = $1',
      [oldRunId],
    );
    expect(existing.rows[0]!.version).toBe(1);
    const keptAttempt = await db.query<{ run_id: string }>(
      'SELECT run_id FROM agent_attempts WHERE id = $1',
      [oldAttempt.rows[0]!.id],
    );
    expect(keptAttempt.rows[0]!.run_id).toBe(oldRunId);

    const versionTwo = await db.query<{ version: number }>(
      `INSERT INTO runs (charge_sheet_id, version) VALUES ($1, 2) RETURNING version`,
      [chargeSheet.id],
    );
    expect(versionTwo.rows[0]!.version).toBe(2);

    await expect(
      db.query(`INSERT INTO runs (charge_sheet_id, version) VALUES ($1, 3)`, [chargeSheet.id]),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      db.query(`UPDATE runs SET version = 2 WHERE id = $1`, [oldRunId]),
    ).rejects.toMatchObject({
      code: '23514',
      constraint: 'runs_version_immutable',
      message: 'A run version cannot change after the run is created.',
    });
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
      'version',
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
