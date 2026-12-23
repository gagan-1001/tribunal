import { afterEach, describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import {
  createJudgeAttempts,
  listAttemptsForRun,
  markAttemptCompleted,
  markAttemptFailed,
  markAttemptRunning,
  retryFailedAttempt,
} from '../server/src/storage/repositories/attempts.js';
import { saveChargeSheet } from '../server/src/storage/repositories/charge-sheets.js';
import { getRun, listRecentRuns, startRun } from '../server/src/storage/repositories/runs.js';
import { ACTIVE_RUN_MESSAGE } from '../server/src/storage/types.js';
import { createTestDatabase } from './helpers/database.js';
import { makeAdvocateSnapshots, makeJudgeSnapshots } from './helpers/fixtures.js';

const databases: Array<Awaited<ReturnType<typeof createTestDatabase>>> = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

async function setup() {
  const db = await createTestDatabase();
  databases.push(db);
  const chargeSheet = await saveChargeSheet(db, TRB_JS_001_CHARGE_SHEET);
  return { db, chargeSheet };
}

describe('run active-state storage rules', () => {
  it('creates a run with four PENDING advocate attempts and blocks a second run', async () => {
    const { db, chargeSheet } = await setup();
    const first = await startRun(db, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    expect(first.run.isActive).toBe(true);
    expect(first.run.version).toBe(1);
    expect(first.attempts).toHaveLength(4);
    expect(first.attempts.map((attempt) => attempt.agentKey).sort()).toEqual(
      ['daenerys-targaryen', 'grey-worm', 'jon-snow', 'tyrion-lannister'].sort(),
    );
    for (const attempt of first.attempts) {
      expect(attempt.status).toBe('PENDING');
      expect(attempt.stage).toBe('ADVOCATE');
      expect(attempt.attemptNumber).toBe(1);
      expect(attempt.retryOfAttemptId).toBeNull();
    }

    const second = await startRun(db, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    expect(second).toEqual({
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

  it('keeps a run active across the gap after four completed advocates and before judge attempts', async () => {
    const { db, chargeSheet } = await setup();
    const started = await startRun(db, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    if (!started.ok) throw new Error('Expected startRun to succeed');

    for (const attempt of started.attempts) {
      await markAttemptRunning(db, attempt.id);
      await markAttemptCompleted(db, attempt.id, {
        rawResponse: '{"position":"justified"}',
        parsedOutput: { position: 'justified' },
      });
    }

    expect((await getRun(db, started.run.id))?.isActive).toBe(true);
    const refused = await startRun(db, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    expect(refused).toEqual({
      ok: false,
      code: 'ACTIVE_RUN',
      message: ACTIVE_RUN_MESSAGE,
    });

    const judges = await createJudgeAttempts(db, {
      runId: started.run.id,
      judgeSnapshots: makeJudgeSnapshots(),
    });
    expect(judges).toHaveLength(3);
    expect(judges.every((attempt) => attempt.stage === 'JUDGE')).toBe(true);
    expect(judges.every((attempt) => attempt.status === 'PENDING')).toBe(true);
    expect((await getRun(db, started.run.id))?.isActive).toBe(true);

    for (const judge of judges) {
      await markAttemptRunning(db, judge.id);
      await markAttemptCompleted(db, judge.id, {
        rawResponse: '{"verdict":"JUSTIFIED"}',
        parsedOutput: { verdict: 'JUSTIFIED' },
      });
    }
    expect((await getRun(db, started.run.id))?.isActive).toBe(false);

    const next = await startRun(db, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    expect(next.ok).toBe(true);
  });

  it('does not make a run stopped with failed attempts block a new run, and refuses its retry while another run is active', async () => {
    const { db, chargeSheet } = await setup();
    const first = await startRun(db, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    if (!first.ok) throw new Error('Expected startRun to succeed');

    const [failedAdvocate, ...otherAdvocates] = first.attempts;
    for (const attempt of otherAdvocates) {
      await markAttemptRunning(db, attempt.id);
      await markAttemptCompleted(db, attempt.id, {
        rawResponse: '{"position":"completed"}',
        parsedOutput: { position: 'completed' },
      });
    }
    await markAttemptRunning(db, failedAdvocate!.id);
    const failed = await markAttemptFailed(db, failedAdvocate!.id, {
      failureCode: 'TIMEOUT',
      failureSummary: 'The model did not answer in time.',
    });
    expect(failed.status).toBe('FAILED');

    expect((await getRun(db, first.run.id))?.isActive).toBe(false);

    const second = await startRun(db, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;

    const blockedRetry = await retryFailedAttempt(db, { attemptId: failed.id });
    expect(blockedRetry).toEqual({
      ok: false,
      code: 'ACTIVE_RUN',
      message: ACTIVE_RUN_MESSAGE,
    });
    const firstRunAttempts = await listAttemptsForRun(db, first.run.id);
    expect(firstRunAttempts.filter((attempt) => attempt.agentKey === failed.agentKey)).toHaveLength(1);

    const secondAttempts = second.attempts;
    for (const attempt of secondAttempts) {
      await markAttemptFailed(db, attempt.id, {
        failureCode: 'PROVIDER_ERROR',
        failureSummary: 'The provider returned an error.',
      });
    }
    expect((await getRun(db, second.run.id))?.isActive).toBe(false);

    const retried = await retryFailedAttempt(db, { attemptId: failed.id });
    expect(retried.ok).toBe(true);
    if (!retried.ok) return;

    expect(retried.attempt.attemptNumber).toBe(2);
    expect(retried.attempt.retryOfAttemptId).toBe(failed.id);
    expect(retried.attempt.status).toBe('PENDING');
    expect(retried.attempt.agentKey).toBe(failed.agentKey);
    expect(retried.attempt.stage).toBe('ADVOCATE');
    expect(retried.attempt.inputSnapshot).toEqual(failedAdvocate!.inputSnapshot);
    expect((await getRun(db, first.run.id))?.isActive).toBe(true);

    const afterRetry = await listAttemptsForRun(db, first.run.id);
    const original = afterRetry.find((attempt) => attempt.id === failed.id);
    expect(original).toEqual(failed);
    expect(afterRetry.filter((attempt) => attempt.agentKey === failed.agentKey)).toHaveLength(2);
  });

  it('refuses retrying an old failed attempt after that agent has a later completed attempt and judges exist', async () => {
    const { db, chargeSheet } = await setup();
    const started = await startRun(db, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    if (!started.ok) throw new Error('Expected startRun to succeed');

    const failedAttempt = started.attempts[0]!;
    await markAttemptFailed(db, failedAttempt.id, {
      failureCode: 'TIMEOUT',
      failureSummary: 'The model did not answer in time.',
    });

    const retried = await retryFailedAttempt(db, { attemptId: failedAttempt.id });
    if (!retried.ok) throw new Error('Expected first retry to succeed');
    await markAttemptRunning(db, retried.attempt.id);
    await markAttemptCompleted(db, retried.attempt.id, {
      rawResponse: '{"position":"completed"}',
      parsedOutput: { position: 'completed' },
    });

    for (const attempt of started.attempts.slice(1)) {
      await markAttemptRunning(db, attempt.id);
      await markAttemptCompleted(db, attempt.id, {
        rawResponse: '{"position":"completed"}',
        parsedOutput: { position: 'completed' },
      });
    }
    await createJudgeAttempts(db, {
      runId: started.run.id,
      judgeSnapshots: makeJudgeSnapshots(),
    });

    const staleRetry = await retryFailedAttempt(db, { attemptId: failedAttempt.id });
    expect(staleRetry).toEqual({
      ok: false,
      code: 'ATTEMPT_NOT_LATEST',
      message: "Only this agent's latest attempt can be retried, and only if it is FAILED.",
    });
    const attempts = await listAttemptsForRun(db, started.run.id);
    expect(attempts.filter((attempt) => attempt.agentKey === failedAttempt.agentKey)).toHaveLength(
      2,
    );
    expect(attempts.some((attempt) => attempt.attemptNumber === 3)).toBe(false);
  });

  it('returns a typed refusal for a second retry while the first retry is unfinished', async () => {
    const { db, chargeSheet } = await setup();
    const started = await startRun(db, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    if (!started.ok) throw new Error('Expected startRun to succeed');

    const failedAttempt = started.attempts[0]!;
    await markAttemptFailed(db, failedAttempt.id, {
      failureCode: 'PROVIDER_ERROR',
      failureSummary: 'The provider returned an error.',
    });

    const firstRetry = await retryFailedAttempt(db, { attemptId: failedAttempt.id });
    expect(firstRetry.ok).toBe(true);

    const secondRetry = await retryFailedAttempt(db, { attemptId: failedAttempt.id });
    expect(secondRetry).toEqual({
      ok: false,
      code: 'ATTEMPT_NOT_LATEST',
      message: "Only this agent's latest attempt can be retried, and only if it is FAILED.",
    });

    const attempts = await listAttemptsForRun(db, started.run.id);
    expect(attempts.filter((attempt) => attempt.agentKey === failedAttempt.agentKey)).toHaveLength(
      2,
    );
  });

  it('refuses retry of an attempt that did not fail', async () => {
    const { db, chargeSheet } = await setup();
    const started = await startRun(db, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    if (!started.ok) throw new Error('Expected startRun to succeed');

    const result = await retryFailedAttempt(db, { attemptId: started.attempts[0]!.id });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('ATTEMPT_NOT_FAILED');
    }
  });

  it('allows only one of two simultaneous run starts on PGlite', async () => {
    const { db, chargeSheet } = await setup();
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

  it('lists the 20 newest runs, newest first, with no verdict data', async () => {
    const { db, chargeSheet } = await setup();
    const ids: string[] = [];
    for (let index = 0; index < 21; index += 1) {
      const inserted = await db.query<{ id: string }>(
        `INSERT INTO runs (charge_sheet_id, version, created_at)
         VALUES ($1, $2, $3) RETURNING id`,
        [chargeSheet.id, index % 2 === 0 ? 1 : 2, new Date(Date.UTC(2026, 0, 1, 0, 0, index))],
      );
      ids.push(inserted.rows[0]!.id);
    }

    const runs = await listRecentRuns(db);
    expect(runs).toHaveLength(20);
    expect(runs.map((run) => run.id)).not.toContain(ids[0]);
    expect(runs[0]!.id).toBe(ids[20]);
    expect(runs.map((run) => run.id)).toEqual([...ids.slice(1)].reverse());
    for (const run of runs) {
      expect(run.title).toBe(TRB_JS_001_CHARGE_SHEET.title);
      expect(run.stage).toBe('ADVOCATE');
      expect(run.isActive).toBe(false);
      expect(run).not.toHaveProperty('verdict');
      expect(run).not.toHaveProperty('agents');
    }
  });

  it('rejects manually changing runs.is_active', async () => {
    const { db, chargeSheet } = await setup();
    const started = await startRun(db, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    if (!started.ok) throw new Error('Expected startRun to succeed');

    try {
      await db.query('UPDATE runs SET is_active = $2 WHERE id = $1', [started.run.id, false]);
      expect.fail('Expected manual is_active change to be rejected');
    } catch (error) {
      expect(error).toMatchObject({
        code: '23514',
        constraint: 'runs_is_active_trigger_managed',
        message: 'runs.is_active is maintained by database triggers.',
      });
    }
  });
});
