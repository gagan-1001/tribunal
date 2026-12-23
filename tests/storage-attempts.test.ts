import { afterEach, describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import { saveChargeSheet } from '../server/src/storage/repositories/charge-sheets.js';
import { createTestDatabase } from './helpers/database.js';
import { expectDatabaseError } from './helpers/expect-error.js';

const databases: Array<Awaited<ReturnType<typeof createTestDatabase>>> = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

async function makeDatabase() {
  const db = await createTestDatabase();
  databases.push(db);
  const chargeSheet = await saveChargeSheet(db, TRB_JS_001_CHARGE_SHEET);
  return { db, chargeSheet };
}

async function makeInactiveRun(
  db: Awaited<ReturnType<typeof createTestDatabase>>,
  chargeSheetId: string,
): Promise<string> {
  const result = await db.query<{ id: string }>(
    'INSERT INTO runs (charge_sheet_id) VALUES ($1) RETURNING id',
    [chargeSheetId],
  );
  return result.rows[0]!.id;
}

function attemptInsertSql(): string {
  return `INSERT INTO agent_attempts (
      run_id, agent_key, stage, attempt_number, status, input_snapshot,
      raw_response, parsed_output, failure_code, failure_summary
    ) VALUES ($1, $2, $3, $4, $5, '{"modelId":"z-ai/glm-5.3:free"}'::jsonb, $6, $7::jsonb, $8, $9)
    RETURNING id`;
}

function retryAttemptInsertSql(): string {
  return `INSERT INTO agent_attempts (
      run_id, agent_key, stage, attempt_number, retry_of_attempt_id, status,
      input_snapshot, raw_response, parsed_output, failure_code, failure_summary
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9::jsonb, $10, $11)
    RETURNING id`;
}

const ORIGINAL_SNAPSHOT = JSON.stringify({ modelId: 'original-model-sentinel' });
const CHANGED_SNAPSHOT = JSON.stringify({ modelId: 'changed-model-sentinel' });

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;

async function insertPendingAttempt(
  db: TestDatabase,
  runId: string,
  agentKey: string,
  stage: 'ADVOCATE' | 'JUDGE',
  attemptNumber: number,
  retryOfAttemptId: string | null = null,
  inputSnapshot: string = ORIGINAL_SNAPSHOT,
): Promise<string> {
  const result = await db.query<{ id: string }>(retryAttemptInsertSql(), [
    runId,
    agentKey,
    stage,
    attemptNumber,
    retryOfAttemptId,
    'PENDING',
    inputSnapshot,
    null,
    null,
    null,
    null,
  ]);
  return result.rows[0]!.id;
}

async function failAttempt(
  db: TestDatabase,
  attemptId: string,
  failureCode = 'TIMEOUT',
  failureSummary = 'Timed out.',
): Promise<void> {
  await db.query(
    `UPDATE agent_attempts
     SET status = 'FAILED', failure_code = $2, failure_summary = $3
     WHERE id = $1`,
    [attemptId, failureCode, failureSummary],
  );
}

async function completeAttempt(db: TestDatabase, attemptId: string): Promise<void> {
  await db.query(`UPDATE agent_attempts SET status = 'RUNNING' WHERE id = $1`, [attemptId]);
  await db.query(
    `UPDATE agent_attempts
     SET status = 'COMPLETED', parsed_output = '{"position":"completed"}'::jsonb
     WHERE id = $1`,
    [attemptId],
  );
}

describe('agent attempt constraints', () => {
  it('requires COMPLETED attempts to have parsed output and no failure', async () => {
    const { db, chargeSheet } = await makeDatabase();
    const runId = await makeInactiveRun(db, chargeSheet.id);
    const attemptId = await insertPendingAttempt(db, runId, 'jon-snow', 'ADVOCATE', 1);
    await db.query(`UPDATE agent_attempts SET status = 'RUNNING' WHERE id = $1`, [attemptId]);

    await expectDatabaseError(
      () =>
        db.query(
          `UPDATE agent_attempts
           SET status = 'COMPLETED'
           WHERE id = $1`,
          [attemptId],
        ),
      { code: '23514', constraint: 'agent_attempts_attempt_state_valid' },
    );

    const secondId = await insertPendingAttempt(db, runId, 'tyrion-lannister', 'ADVOCATE', 1);
    await db.query(`UPDATE agent_attempts SET status = 'RUNNING' WHERE id = $1`, [secondId]);
    await expectDatabaseError(
      () =>
        db.query(
          `UPDATE agent_attempts
           SET status = 'COMPLETED', parsed_output = '{}'::jsonb,
               failure_code = 'TIMEOUT', failure_summary = 'Timed out.'
           WHERE id = $1`,
          [secondId],
        ),
      { code: '23514', constraint: 'agent_attempts_attempt_state_valid' },
    );
  });

  it('requires FAILED attempts to have a failure code and summary and no parsed output', async () => {
    const { db, chargeSheet } = await makeDatabase();
    const runId = await makeInactiveRun(db, chargeSheet.id);

    const invalidFailures = [
      ['jon-snow', null, null, 'Timed out.'],
      ['tyrion-lannister', null, 'TIMEOUT', null],
      ['daenerys-targaryen', '{}', 'TIMEOUT', 'Timed out.'],
      ['grey-worm', null, '   ', 'Timed out.'],
    ] as const;

    for (const [
      agentKey,
      parsedOutput,
      failureCode,
      failureSummary,
    ] of invalidFailures) {
      const attemptId = await insertPendingAttempt(db, runId, agentKey, 'ADVOCATE', 1);
      await expectDatabaseError(
        () =>
          db.query(
            `UPDATE agent_attempts
             SET status = 'FAILED', parsed_output = $2::jsonb,
                 failure_code = $3, failure_summary = $4
             WHERE id = $1`,
            [attemptId, parsedOutput, failureCode, failureSummary],
          ),
        { code: '23514', constraint: 'agent_attempts_attempt_state_valid' },
      );
    }
  });

  it('rejects a duplicate attempt number for one agent in a run', async () => {
    const { db, chargeSheet } = await makeDatabase();
    const runId = await makeInactiveRun(db, chargeSheet.id);
    const firstId = await insertPendingAttempt(db, runId, 'jon-snow', 'ADVOCATE', 1);
    await failAttempt(db, firstId);

    await expectDatabaseError(
      () =>
        db.query(attemptInsertSql(), [
          runId,
          'jon-snow',
          'ADVOCATE',
          1,
          'PENDING',
          null,
          null,
          null,
          null,
        ]),
      { code: '23505', constraint: 'agent_attempts_attempt_number_unique' },
    );
  });

  it('rejects two unfinished attempts for one agent in a run but allows terminal history', async () => {
    const { db, chargeSheet } = await makeDatabase();
    const runId = await makeInactiveRun(db, chargeSheet.id);
    const firstId = await insertPendingAttempt(db, runId, 'jon-snow', 'ADVOCATE', 1);
    await failAttempt(db, firstId);
    const secondId = await insertPendingAttempt(db, runId, 'jon-snow', 'ADVOCATE', 2, firstId);

    await expectDatabaseError(
      () => insertPendingAttempt(db, runId, 'jon-snow', 'ADVOCATE', 3, secondId),
      {
        code: '23514',
        constraint: 'agent_attempts_retry_latest_failed',
        message: 'A retry must reference the latest FAILED attempt for the same agent in the same run.',
      },
    );
  });

  it('rejects changing an input snapshot and rejects deleting attempts', async () => {
    const { db, chargeSheet } = await makeDatabase();
    const runId = await makeInactiveRun(db, chargeSheet.id);
    const inserted = await db.query<{ id: string }>(attemptInsertSql(), [
      runId,
      'jon-snow',
      'ADVOCATE',
      1,
      'PENDING',
      null,
      null,
      null,
      null,
    ]);
    const attemptId = inserted.rows[0]!.id;

    await expectDatabaseError(
      () =>
        db.query(
          'UPDATE agent_attempts SET input_snapshot = $2::jsonb WHERE id = $1',
          [attemptId, '{"changed":true}'],
        ),
      {
        code: '23514',
        constraint: 'agent_attempts_input_snapshot_immutable',
        message: 'Agent attempt identity and input snapshot cannot be changed after they are saved.',
      },
    );
    await expectDatabaseError(
      () => db.query('DELETE FROM agent_attempts WHERE id = $1', [attemptId]),
      {
        code: '23514',
        constraint: 'agent_attempts_append_only',
        message: 'Agent attempts cannot be deleted.',
      },
    );
  });

  it('allows only PENDING to RUNNING or FAILED and RUNNING to COMPLETED or FAILED', async () => {
    const { db, chargeSheet } = await makeDatabase();
    const runId = await makeInactiveRun(db, chargeSheet.id);
    const first = await db.query<{ id: string }>(attemptInsertSql(), [
      runId,
      'jon-snow',
      'ADVOCATE',
      1,
      'PENDING',
      null,
      null,
      null,
      null,
    ]);
    const attemptId = first.rows[0]!.id;

    await expectDatabaseError(
      () =>
        db.query(
          `UPDATE agent_attempts
           SET status = 'COMPLETED', parsed_output = '{}'::jsonb
           WHERE id = $1`,
          [attemptId],
        ),
      {
        code: '23514',
        constraint: 'agent_attempts_status_transition',
        message:
          'Attempt status may only change PENDING to RUNNING or FAILED, or RUNNING to COMPLETED or FAILED.',
      },
    );

    await db.query(`UPDATE agent_attempts SET status = 'RUNNING' WHERE id = $1`, [attemptId]);
    await expectDatabaseError(
      () => db.query(`UPDATE agent_attempts SET status = 'PENDING' WHERE id = $1`, [attemptId]),
      {
        code: '23514',
        constraint: 'agent_attempts_status_transition',
      },
    );

    await db.query(
      `UPDATE agent_attempts
       SET status = 'COMPLETED', parsed_output = '{}'::jsonb
       WHERE id = $1`,
      [attemptId],
    );
    await expectDatabaseError(
      () =>
        db.query(
          `UPDATE agent_attempts
           SET status = 'FAILED', failure_code = 'TIMEOUT', failure_summary = 'Timed out.'
           WHERE id = $1`,
          [attemptId],
        ),
      {
        code: '23514',
        constraint: 'agent_attempts_terminal_immutable',
        message: 'Finished attempts cannot be changed.',
      },
    );
    for (const forbiddenStatus of ['PENDING', 'RUNNING']) {
      await expectDatabaseError(
        () =>
          db.query('UPDATE agent_attempts SET status = $2 WHERE id = $1', [
            attemptId,
            forbiddenStatus,
          ]),
        {
          code: '23514',
          constraint: 'agent_attempts_terminal_immutable',
        },
      );
    }
    await expectDatabaseError(
      () =>
        db.query('UPDATE agent_attempts SET raw_response = $2 WHERE id = $1', [
          attemptId,
          '{"position":"changed"}',
        ]),
      {
        code: '23514',
        constraint: 'agent_attempts_terminal_immutable',
      },
    );

    const second = await db.query<{ id: string }>(attemptInsertSql(), [
      runId,
      'tyrion-lannister',
      'ADVOCATE',
      1,
      'PENDING',
      null,
      null,
      null,
      null,
    ]);
    const secondId = second.rows[0]!.id;
    await db.query(
      `UPDATE agent_attempts
       SET status = 'FAILED', failure_code = 'LIMIT', failure_summary = 'Daily model call limit reached.'
       WHERE id = $1`,
      [secondId],
    );
    await expectDatabaseError(
      () =>
        db.query(
          `UPDATE agent_attempts
           SET status = 'COMPLETED', parsed_output = '{}'::jsonb
           WHERE id = $1`,
          [secondId],
        ),
      {
        code: '23514',
        constraint: 'agent_attempts_terminal_immutable',
      },
    );
    for (const forbiddenStatus of ['PENDING', 'RUNNING']) {
      await expectDatabaseError(
        () =>
          db.query('UPDATE agent_attempts SET status = $2 WHERE id = $1', [
            secondId,
            forbiddenStatus,
          ]),
        {
          code: '23514',
          constraint: 'agent_attempts_terminal_immutable',
        },
      );
    }
  });

  it('rejects a new attempt for an agent that already has a COMPLETED attempt in the run', async () => {
    const { db, chargeSheet } = await makeDatabase();
    const runId = await makeInactiveRun(db, chargeSheet.id);

    const failedId = await insertPendingAttempt(db, runId, 'jon-snow', 'ADVOCATE', 1);
    await failAttempt(db, failedId);
    const completedId = await insertPendingAttempt(
      db,
      runId,
      'jon-snow',
      'ADVOCATE',
      2,
      failedId,
    );
    await completeAttempt(db, completedId);

    await expectDatabaseError(
      () =>
        db.query(retryAttemptInsertSql(), [
          runId,
          'jon-snow',
          'ADVOCATE',
          3,
          completedId,
          'PENDING',
          ORIGINAL_SNAPSHOT,
          null,
          null,
          null,
          null,
        ]),
      {
        code: '23514',
        constraint: 'agent_attempts_completed_agent_immutable',
        message: 'An agent that already has a completed attempt cannot be attempted again in the same run.',
      },
    );
  });

  it('validates that retries reference the latest FAILED attempt with the next number and original snapshot', async () => {
    const { db, chargeSheet } = await makeDatabase();
    const firstRunId = await makeInactiveRun(db, chargeSheet.id);
    const secondRunId = await makeInactiveRun(db, chargeSheet.id);

    const failedId = await insertPendingAttempt(db, firstRunId, 'jon-snow', 'ADVOCATE', 1);
    await failAttempt(db, failedId);

    await expectDatabaseError(
      () =>
        db.query(retryAttemptInsertSql(), [
          firstRunId,
          'tyrion-lannister',
          'ADVOCATE',
          2,
          failedId,
          'PENDING',
          ORIGINAL_SNAPSHOT,
          null,
          null,
          null,
          null,
        ]),
      {
        code: '23514',
        constraint: 'agent_attempts_retry_latest_failed',
        message: 'A retry must reference the latest FAILED attempt for the same agent in the same run.',
      },
    );

    await expectDatabaseError(
      () =>
        db.query(retryAttemptInsertSql(), [
          secondRunId,
          'jon-snow',
          'ADVOCATE',
          2,
          failedId,
          'PENDING',
          ORIGINAL_SNAPSHOT,
          null,
          null,
          null,
          null,
        ]),
      {
        code: '23514',
        constraint: 'agent_attempts_retry_latest_failed',
      },
    );

    const latestFailedId = await insertPendingAttempt(
      db,
      firstRunId,
      'daenerys-targaryen',
      'ADVOCATE',
      1,
    );
    await failAttempt(db, latestFailedId);
    const laterFailedId = await insertPendingAttempt(
      db,
      firstRunId,
      'daenerys-targaryen',
      'ADVOCATE',
      2,
      latestFailedId,
    );
    await failAttempt(db, laterFailedId, 'TIMEOUT', 'Timed out again.');
    await expectDatabaseError(
      () =>
        db.query(retryAttemptInsertSql(), [
          firstRunId,
          'daenerys-targaryen',
          'ADVOCATE',
          3,
          latestFailedId,
          'PENDING',
          ORIGINAL_SNAPSHOT,
          null,
          null,
          null,
          null,
        ]),
      {
        code: '23514',
        constraint: 'agent_attempts_retry_latest_failed',
      },
    );

    const wrongNumberFailedId = await insertPendingAttempt(
      db,
      firstRunId,
      'grey-worm',
      'ADVOCATE',
      1,
    );
    await failAttempt(db, wrongNumberFailedId);
    await expectDatabaseError(
      () =>
        db.query(retryAttemptInsertSql(), [
          firstRunId,
          'grey-worm',
          'ADVOCATE',
          3,
          wrongNumberFailedId,
          'PENDING',
          ORIGINAL_SNAPSHOT,
          null,
          null,
          null,
          null,
        ]),
      {
        code: '23514',
        constraint: 'agent_attempts_retry_attempt_number',
        message: 'A retry attempt number must be the next number after the failed attempt.',
      },
    );

    const snapshotFailedId = await insertPendingAttempt(
      db,
      secondRunId,
      'tyrion-lannister',
      'ADVOCATE',
      1,
    );
    await failAttempt(db, snapshotFailedId);
    await expectDatabaseError(
      () =>
        db.query(retryAttemptInsertSql(), [
          secondRunId,
          'tyrion-lannister',
          'ADVOCATE',
          2,
          snapshotFailedId,
          'PENDING',
          CHANGED_SNAPSHOT,
          null,
          null,
          null,
          null,
        ]),
      {
        code: '23514',
        constraint: 'agent_attempts_retry_input_snapshot',
        message: 'A retry must copy the failed attempt input snapshot exactly.',
      },
    );
  });

  it('rejects a judge attempt until all four advocates are COMPLETED', async () => {
    const { db, chargeSheet } = await makeDatabase();
    const runId = await makeInactiveRun(db, chargeSheet.id);

    await expectDatabaseError(
      () =>
        db.query(attemptInsertSql(), [
          runId,
          'judge-a',
          'JUDGE',
          1,
          'PENDING',
          null,
          null,
          null,
          null,
        ]),
      {
        code: '23514',
        constraint: 'agent_attempts_judge_gate',
        message: 'No judge attempt may start until all four advocates have completed.',
      },
    );
  });

  it('requires new attempts to be inserted as PENDING', async () => {
    const { db, chargeSheet } = await makeDatabase();
    const runId = await makeInactiveRun(db, chargeSheet.id);

    const invalidStarts = [
      ['jon-snow', 'RUNNING', null, null, null, null],
      ['tyrion-lannister', 'COMPLETED', '{"position":"justified"}', '{"position":"justified"}', null, null],
      ['daenerys-targaryen', 'FAILED', null, null, 'TIMEOUT', 'Timed out.'],
    ] as const;

    for (const [agentKey, status, rawResponse, parsedOutput, failureCode, failureSummary] of invalidStarts) {
      await expectDatabaseError(
        () =>
          db.query(attemptInsertSql(), [
            runId,
            agentKey,
            'ADVOCATE',
            1,
            status,
            rawResponse,
            parsedOutput,
            failureCode,
            failureSummary,
          ]),
        {
          code: '23514',
          constraint: 'agent_attempts_insert_pending',
          message: 'New agent attempts must start as PENDING.',
        },
      );
    }
  });

  it('requires attempt 1 to have no retry reference and later attempts to have one', async () => {
    const { db, chargeSheet } = await makeDatabase();
    const runId = await makeInactiveRun(db, chargeSheet.id);

    const prior = await db.query<{ id: string }>(attemptInsertSql(), [
      runId,
      'grey-worm',
      'ADVOCATE',
      1,
      'PENDING',
      null,
      null,
      null,
      null,
    ]);

    await expectDatabaseError(
      () =>
        db.query(retryAttemptInsertSql(), [
          runId,
          'jon-snow',
          'ADVOCATE',
          1,
          prior.rows[0]!.id,
          'PENDING',
          ORIGINAL_SNAPSHOT,
          null,
          null,
          null,
          null,
        ]),
      {
        code: '23514',
        constraint: 'agent_attempts_first_attempt_no_retry',
        message: 'Attempt 1 cannot have a retry_of_attempt_id.',
      },
    );

    const failed = await db.query<{ id: string }>(attemptInsertSql(), [
      runId,
      'tyrion-lannister',
      'ADVOCATE',
      1,
      'PENDING',
      null,
      null,
      null,
      null,
    ]);
    await db.query(
      `UPDATE agent_attempts
       SET status = 'FAILED', failure_code = 'TIMEOUT', failure_summary = 'Timed out.'
       WHERE id = $1`,
      [failed.rows[0]!.id],
    );

    await expectDatabaseError(
      () =>
        db.query(retryAttemptInsertSql(), [
          runId,
          'tyrion-lannister',
          'ADVOCATE',
          2,
          null,
          'PENDING',
          ORIGINAL_SNAPSHOT,
          null,
          null,
          null,
          null,
        ]),
      {
        code: '23514',
        constraint: 'agent_attempts_later_attempt_requires_retry',
        message: 'Attempts after attempt 1 must have a retry_of_attempt_id.',
      },
    );
  });
});
