import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import type { Database } from '../server/src/storage/database.js';
import { MIGRATIONS } from '../server/src/storage/migrations.js';
import { runMigrations } from '../server/src/storage/migrate.js';
import { createPgDatabase } from '../server/src/storage/pg.js';
import {
  createJudgeAttempts,
  createJudgeAttemptsIfReady,
  markAttemptCompleted,
  markAttemptFailed,
  markAttemptRunning,
  retryFailedAttempt,
} from '../server/src/storage/repositories/attempts.js';
import { saveChargeSheet } from '../server/src/storage/repositories/charge-sheets.js';
import {
  claimModelCall,
  getModelCallUsage,
} from '../server/src/storage/repositories/model-call-usage.js';
import { getRun, startRun } from '../server/src/storage/repositories/runs.js';
import { ACTIVE_RUN_MESSAGE } from '../server/src/storage/types.js';
import { makeAdvocateSnapshots, makeJudgeSnapshots } from './helpers/fixtures.js';
import { resolveTestDatabaseUrl } from './helpers/test-database-url.js';

const testDatabaseUrl = resolveTestDatabaseUrl(process.env);
const describePostgres = testDatabaseUrl === null ? describe.skip : describe;

describePostgres('true parallel PostgreSQL', () => {
  let db: Database;

  beforeEach(async () => {
    db = createPgDatabase(testDatabaseUrl!);
    await db.query(
      'DROP TABLE IF EXISTS agent_attempts, runs, charge_sheets, model_call_usage, schema_migrations CASCADE',
    );
    await runMigrations(db);
  });

  afterEach(async () => {
    await db.query(
      'DROP TABLE IF EXISTS agent_attempts, runs, charge_sheets, model_call_usage, schema_migrations CASCADE',
    );
    await db.close();
  });

  it('allows only one of two truly simultaneous run starts', async () => {
    const chargeSheet = await saveChargeSheet(db, TRB_JS_001_CHARGE_SHEET);
    const results = await Promise.all([
      startRun(db, {
        chargeSheetId: chargeSheet.id,
        advocateSnapshots: makeAdvocateSnapshots(),
      }),
      startRun(db, {
        chargeSheetId: chargeSheet.id,
        advocateSnapshots: makeAdvocateSnapshots(),
      }),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const refused = results.find((result) => !result.ok);
    expect(refused).toEqual({
      ok: false,
      code: 'ACTIVE_RUN',
      message: ACTIVE_RUN_MESSAGE,
    });

    const runs = await db.query<{ count: string }>('SELECT count(*)::text AS count FROM runs');
    expect(runs.rows[0]!.count).toBe('1');
    const attempts = await db.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM agent_attempts',
    );
    expect(attempts.rows[0]!.count).toBe('4');
  });

  it.each([
    { third: 'COMPLETED', fourth: 'COMPLETED', expectedActive: true },
    { third: 'FAILED', fourth: 'FAILED', expectedActive: false },
    { third: 'COMPLETED', fourth: 'FAILED', expectedActive: false },
  ] as const)(
    'computes is_active correctly when the last two advocates finish together ($third, $fourth)',
    async ({ third, fourth, expectedActive }) => {
      const chargeSheet = await saveChargeSheet(db, TRB_JS_001_CHARGE_SHEET);
      const started = await startRun(db, {
        chargeSheetId: chargeSheet.id,
        advocateSnapshots: makeAdvocateSnapshots(),
      });
      if (!started.ok) throw new Error('Expected startRun to succeed');

      const firstTwo = started.attempts.slice(0, 2);
      for (const attempt of firstTwo) {
        await markAttemptRunning(db, attempt.id);
        await markAttemptCompleted(db, attempt.id, {
          rawResponse: '{"position":"completed"}',
          parsedOutput: { position: 'completed' },
        });
      }

      const lastTwo = started.attempts.slice(2);
      for (const attempt of lastTwo) {
        await markAttemptRunning(db, attempt.id);
      }

      const finish = (attemptId: string, outcome: 'COMPLETED' | 'FAILED') =>
        outcome === 'COMPLETED'
          ? markAttemptCompleted(db, attemptId, {
              rawResponse: '{"position":"completed"}',
              parsedOutput: { position: 'completed' },
            })
          : markAttemptFailed(db, attemptId, {
              failureCode: 'TIMEOUT',
              failureSummary: 'The model did not answer in time.',
            });

      await Promise.all([
        finish(lastTwo[0]!.id, third),
        finish(lastTwo[1]!.id, fourth),
      ]);

      const run = await getRun(db, started.run.id);
      expect(run?.isActive).toBe(expectedActive);

      const nextStart = await startRun(db, {
        chargeSheetId: chargeSheet.id,
        advocateSnapshots: makeAdvocateSnapshots(),
      });
      if (expectedActive) {
        expect(nextStart).toEqual({
          ok: false,
          code: 'ACTIVE_RUN',
          message: ACTIVE_RUN_MESSAGE,
        });
      } else {
        expect(nextStart.ok).toBe(true);
      }
    },
  );

  it('allows only one of two simultaneous retries of the same failed attempt', async () => {
    const chargeSheet = await saveChargeSheet(db, TRB_JS_001_CHARGE_SHEET);
    const started = await startRun(db, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    if (!started.ok) throw new Error('Expected startRun to succeed');

    const failed = await markAttemptFailed(db, started.attempts[0]!.id, {
      failureCode: 'TIMEOUT',
      failureSummary: 'The model did not answer in time.',
    });

    const results = await Promise.all([
      retryFailedAttempt(db, { attemptId: failed.id }),
      retryFailedAttempt(db, { attemptId: failed.id }),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ok)).toEqual({
      ok: false,
      code: 'ATTEMPT_NOT_LATEST',
      message: "Only this agent's latest attempt can be retried, and only if it is FAILED.",
    });

    const attempts = await db.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM agent_attempts
       WHERE run_id = $1 AND agent_key = $2`,
      [started.run.id, failed.agentKey],
    );
    expect(attempts.rows[0]!.count).toBe('2');
  });

  it('allows simultaneous retries of two different failed agents without deadlocking', async () => {
    const chargeSheet = await saveChargeSheet(db, TRB_JS_001_CHARGE_SHEET);
    const started = await startRun(db, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    if (!started.ok) throw new Error('Expected startRun to succeed');

    const firstFailed = await markAttemptFailed(db, started.attempts[0]!.id, {
      failureCode: 'TIMEOUT',
      failureSummary: 'The first model call did not answer in time.',
    });
    const secondFailed = await markAttemptFailed(db, started.attempts[1]!.id, {
      failureCode: 'PROVIDER_ERROR',
      failureSummary: 'The second model call failed at the provider.',
    });

    const results = await Promise.all([
      retryFailedAttempt(db, { attemptId: firstFailed.id }),
      retryFailedAttempt(db, { attemptId: secondFailed.id }),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(2);
    const accepted = results.flatMap((result) => (result.ok ? [result.attempt] : []));
    expect(accepted).toHaveLength(2);
    expect(accepted.every((attempt) => attempt.status === 'PENDING')).toBe(true);
    expect(accepted.every((attempt) => attempt.attemptNumber === 2)).toBe(true);
    expect(new Set(accepted.map((attempt) => attempt.agentKey)).size).toBe(2);
    expect(accepted.map((attempt) => attempt.retryOfAttemptId).sort()).toEqual(
      [firstFailed.id, secondFailed.id].sort(),
    );
  });

  it('stops parallel model-call claims exactly at the daily limit', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => claimModelCall(db, 5)),
    );

    expect(results.filter((result) => result.claimed)).toHaveLength(5);
    const accepted = results.filter((result) => result.claimed);
    expect(accepted.map((result) => result.calls).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
    const refused = results.filter((result) => !result.claimed);
    expect(refused).toHaveLength(15);
    expect(refused.every((result) => result.calls === 5)).toBe(true);

    const usage = await getModelCallUsage(db, accepted[0]!.dayUtc);
    expect(usage?.calls).toBe(5);
  });

  it('creates exactly three judge attempts when the last two advocates finish together', async () => {
    const chargeSheet = await saveChargeSheet(db, TRB_JS_001_CHARGE_SHEET);
    const started = await startRun(db, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    if (!started.ok) throw new Error('Expected startRun to succeed');

    const [first, second, third, fourth] = started.attempts;
    for (const attempt of [first!, second!]) {
      await markAttemptRunning(db, attempt.id);
      await markAttemptCompleted(db, attempt.id, {
        rawResponse: '{"position":"completed"}',
        parsedOutput: { position: 'completed' },
      });
    }
    await markAttemptRunning(db, third!.id);
    await markAttemptRunning(db, fourth!.id);
    await Promise.all([
      markAttemptCompleted(db, third!.id, {
        rawResponse: '{"position":"completed"}',
        parsedOutput: { position: 'completed' },
      }),
      markAttemptCompleted(db, fourth!.id, {
        rawResponse: '{"position":"completed"}',
        parsedOutput: { position: 'completed' },
      }),
    ]);

    const gates = await Promise.all([
      createJudgeAttemptsIfReady(db, {
        runId: started.run.id,
        judgeSnapshots: makeJudgeSnapshots(),
      }),
      createJudgeAttemptsIfReady(db, {
        runId: started.run.id,
        judgeSnapshots: makeJudgeSnapshots(),
      }),
    ]);
    expect(gates.filter((gate) => gate.created)).toHaveLength(1);

    const judges = await db.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM agent_attempts
       WHERE run_id = $1 AND stage = 'JUDGE'`,
      [started.run.id],
    );
    expect(judges.rows[0]!.count).toBe('3');
    expect((await getRun(db, started.run.id))?.isActive).toBe(true);
  });

  it('serialises two concurrent migration runs and creates one judge stage after the advocate gate', async () => {
    await db.query(
      'DROP TABLE IF EXISTS agent_attempts, runs, charge_sheets, model_call_usage, schema_migrations CASCADE',
    );
    const migrationRuns = await Promise.all([runMigrations(db), runMigrations(db)]);
    const applied = migrationRuns.flatMap((result) => result.applied).sort();
    expect(applied).toEqual(MIGRATIONS.map((migration) => migration.version).sort());

    const chargeSheet = await saveChargeSheet(db, TRB_JS_001_CHARGE_SHEET);
    const started = await startRun(db, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    if (!started.ok) throw new Error('Expected startRun to succeed');
    for (const attempt of started.attempts) {
      await markAttemptRunning(db, attempt.id);
      await markAttemptCompleted(db, attempt.id, {
        rawResponse: '{"position":"completed"}',
        parsedOutput: { position: 'completed' },
      });
    }
    const judges = await createJudgeAttempts(db, {
      runId: started.run.id,
      judgeSnapshots: makeJudgeSnapshots(),
    });
    expect(judges).toHaveLength(3);
    expect((await getRun(db, started.run.id))?.isActive).toBe(true);
  });
});
