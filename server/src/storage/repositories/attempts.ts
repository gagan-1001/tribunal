import type { Database, SqlClient } from '../database.js';
import { isUniqueViolation } from '../errors.js';
import { ATTEMPT_COLUMNS, toAgentAttempt, type AgentAttemptRow } from '../rows.js';
import {
  ACTIVE_RUN_MESSAGE,
  ATTEMPT_NOT_FAILED_MESSAGE,
  ATTEMPT_NOT_FOUND_MESSAGE,
  ATTEMPT_NOT_LATEST_MESSAGE,
  DAILY_LIMIT_FAILURE_CODE,
  DAILY_LIMIT_FAILURE_SUMMARY,
  DAILY_LIMIT_MESSAGE,
  INTERRUPTED_FAILURE_CODE,
  INTERRUPTED_FAILURE_SUMMARY,
  JUDGE_KEYS,
  type AgentAttemptRecord,
  type ClaimAttemptCallInput,
  type ClaimAttemptCallResult,
  type CreateJudgeAttemptsIfReadyInput,
  type CreateJudgeAttemptsIfReadyResult,
  type CreateJudgeAttemptsInput,
  type MarkAttemptCompletedInput,
  type MarkAttemptFailedInput,
  type RetryFailedAttemptInput,
  type RetryFailedAttemptResult,
} from '../types.js';
import { insertAttemptRow } from './insert-attempt.js';
import { claimModelCall, getTodayModelCallUsage } from './model-call-usage.js';

const ATTEMPT_NOT_FOUND_ERROR = 'Agent attempt not found.';

async function requireUpdatedAttempt(
  client: SqlClient,
  result: { rows: AgentAttemptRow[] },
): Promise<AgentAttemptRecord> {
  const row = result.rows[0];
  if (row === undefined) {
    throw new Error(ATTEMPT_NOT_FOUND_ERROR);
  }
  return toAgentAttempt(row);
}

export async function getAttempt(
  client: SqlClient,
  attemptId: string,
): Promise<AgentAttemptRecord | null> {
  const result = await client.query<AgentAttemptRow>(
    `SELECT ${ATTEMPT_COLUMNS} FROM agent_attempts WHERE id = $1`,
    [attemptId],
  );
  const row = result.rows[0];
  return row === undefined ? null : toAgentAttempt(row);
}

export async function listAttemptsForRun(
  client: SqlClient,
  runId: string,
): Promise<readonly AgentAttemptRecord[]> {
  const result = await client.query<AgentAttemptRow>(
    `SELECT ${ATTEMPT_COLUMNS} FROM agent_attempts
     WHERE run_id = $1
     ORDER BY agent_key, attempt_number`,
    [runId],
  );
  return result.rows.map(toAgentAttempt);
}

export async function createJudgeAttempts(
  database: Database,
  input: CreateJudgeAttemptsInput,
): Promise<readonly AgentAttemptRecord[]> {
  return database.transaction(async (tx) => {
    const attempts: AgentAttemptRecord[] = [];
    for (const judgeKey of ['judge-a', 'judge-b', 'judge-c'] as const) {
      attempts.push(
        await insertAttemptRow(tx, {
          runId: input.runId,
          agentKey: judgeKey,
          stage: 'JUDGE',
          attemptNumber: 1,
          retryOfAttemptId: null,
          inputSnapshot: input.judgeSnapshots[judgeKey],
        }),
      );
    }
    return attempts;
  });
}

export async function markAttemptRunning(
  client: SqlClient,
  attemptId: string,
): Promise<AgentAttemptRecord> {
  const result = await client.query<AgentAttemptRow>(
    `UPDATE agent_attempts
     SET status = 'RUNNING', started_at = COALESCE(started_at, CURRENT_TIMESTAMP)
     WHERE id = $1
     RETURNING ${ATTEMPT_COLUMNS}`,
    [attemptId],
  );
  return requireUpdatedAttempt(client, result);
}

export async function markAttemptCompleted(
  client: SqlClient,
  attemptId: string,
  input: MarkAttemptCompletedInput,
): Promise<AgentAttemptRecord> {
  const result = await client.query<AgentAttemptRow>(
    `UPDATE agent_attempts
     SET status = 'COMPLETED',
         raw_response = $2,
         parsed_output = $3::jsonb,
         provider_metadata = $4::jsonb,
         finished_at = CURRENT_TIMESTAMP
     WHERE id = $1
     RETURNING ${ATTEMPT_COLUMNS}`,
    [
      attemptId,
      input.rawResponse,
      JSON.stringify(input.parsedOutput),
      input.providerMetadata === undefined ? null : JSON.stringify(input.providerMetadata),
    ],
  );
  return requireUpdatedAttempt(client, result);
}

export async function markAttemptFailed(
  client: SqlClient,
  attemptId: string,
  input: MarkAttemptFailedInput,
): Promise<AgentAttemptRecord> {
  const result = await client.query<AgentAttemptRow>(
    `UPDATE agent_attempts
     SET status = 'FAILED',
         raw_response = $5,
         failure_code = $2,
         failure_summary = $3,
         failure_details = $4::jsonb,
         provider_metadata = $6::jsonb,
         finished_at = CURRENT_TIMESTAMP
     WHERE id = $1
     RETURNING ${ATTEMPT_COLUMNS}`,
    [
      attemptId,
      input.failureCode,
      input.failureSummary,
      input.failureDetails === undefined ? null : JSON.stringify(input.failureDetails),
      input.rawResponse ?? null,
      input.providerMetadata === undefined ? null : JSON.stringify(input.providerMetadata),
    ],
  );
  return requireUpdatedAttempt(client, result);
}

/**
 * Completes an attempt only while it is still RUNNING. Returns null when
 * startup recovery already finished it; the caller then changes nothing.
 */
export async function completeRunningAttempt(
  client: SqlClient,
  attemptId: string,
  input: MarkAttemptCompletedInput,
): Promise<AgentAttemptRecord | null> {
  const result = await client.query<AgentAttemptRow>(
    `UPDATE agent_attempts
     SET status = 'COMPLETED',
         raw_response = $2,
         parsed_output = $3::jsonb,
         provider_metadata = $4::jsonb,
         finished_at = CURRENT_TIMESTAMP
     WHERE id = $1 AND status = 'RUNNING'
     RETURNING ${ATTEMPT_COLUMNS}`,
    [
      attemptId,
      input.rawResponse,
      JSON.stringify(input.parsedOutput),
      input.providerMetadata === undefined ? null : JSON.stringify(input.providerMetadata),
    ],
  );
  const row = result.rows[0];
  return row === undefined ? null : toAgentAttempt(row);
}

/**
 * Fails an attempt only while it is still RUNNING. Returns null when startup
 * recovery already finished it; the caller then changes nothing.
 */
export async function failRunningAttempt(
  client: SqlClient,
  attemptId: string,
  input: MarkAttemptFailedInput,
): Promise<AgentAttemptRecord | null> {
  const result = await client.query<AgentAttemptRow>(
    `UPDATE agent_attempts
     SET status = 'FAILED',
         raw_response = $5,
         failure_code = $2,
         failure_summary = $3,
         failure_details = $4::jsonb,
         provider_metadata = $6::jsonb,
         finished_at = CURRENT_TIMESTAMP
     WHERE id = $1 AND status = 'RUNNING'
     RETURNING ${ATTEMPT_COLUMNS}`,
    [
      attemptId,
      input.failureCode,
      input.failureSummary,
      input.failureDetails === undefined ? null : JSON.stringify(input.failureDetails),
      input.rawResponse ?? null,
      input.providerMetadata === undefined ? null : JSON.stringify(input.providerMetadata),
    ],
  );
  const row = result.rows[0];
  return row === undefined ? null : toAgentAttempt(row);
}

/**
 * Fails an attempt only while it is still PENDING or RUNNING. Used after an
 * unexpected error so no attempt is left unfinished when the database is
 * reachable. Returns null when recovery or another writer already finished it.
 */
export async function failUnfinishedAttempt(
  client: SqlClient,
  attemptId: string,
  input: MarkAttemptFailedInput,
): Promise<AgentAttemptRecord | null> {
  const result = await client.query<AgentAttemptRow>(
    `UPDATE agent_attempts
     SET status = 'FAILED',
         raw_response = $5,
         failure_code = $2,
         failure_summary = $3,
         failure_details = $4::jsonb,
         provider_metadata = $6::jsonb,
         finished_at = CURRENT_TIMESTAMP
     WHERE id = $1 AND status IN ('PENDING', 'RUNNING')
     RETURNING ${ATTEMPT_COLUMNS}`,
    [
      attemptId,
      input.failureCode,
      input.failureSummary,
      input.failureDetails === undefined ? null : JSON.stringify(input.failureDetails),
      input.rawResponse ?? null,
      input.providerMetadata === undefined ? null : JSON.stringify(input.providerMetadata),
    ],
  );
  const row = result.rows[0];
  return row === undefined ? null : toAgentAttempt(row);
}

/**
 * Claims one daily model call and marks the attempt RUNNING with its provider
 * call start time in the same transaction. When the limit is reached, the
 * attempt is recorded as FAILED and no provider call may start. It never runs
 * a model call itself, so no transaction is held open during one.
 */
export async function claimAttemptCall(
  database: Database,
  input: ClaimAttemptCallInput,
): Promise<ClaimAttemptCallResult> {
  return database.transaction(async (tx) => {
    const locked = await tx.query<AgentAttemptRow>(
      `SELECT ${ATTEMPT_COLUMNS} FROM agent_attempts WHERE id = $1 FOR UPDATE`,
      [input.attemptId],
    );
    const row = locked.rows[0];
    if (row === undefined) {
      return { claimed: false, code: 'NOT_RUNNABLE', attempt: null } as const;
    }
    const attempt = toAgentAttempt(row);
    if (attempt.status !== 'PENDING') {
      return { claimed: false, code: 'NOT_RUNNABLE', attempt } as const;
    }

    const claim = await claimModelCall(tx, input.dailyLimit);
    if (!claim.claimed) {
      const failed = await markAttemptFailed(tx, attempt.id, {
        failureCode: DAILY_LIMIT_FAILURE_CODE,
        failureSummary: DAILY_LIMIT_FAILURE_SUMMARY,
      });
      return { claimed: false, code: 'DAILY_LIMIT', attempt: failed } as const;
    }

    const running = await tx.query<AgentAttemptRow>(
      `UPDATE agent_attempts
       SET status = 'RUNNING',
           started_at = COALESCE(started_at, CURRENT_TIMESTAMP),
           provider_call_started_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND status = 'PENDING'
       RETURNING ${ATTEMPT_COLUMNS}`,
      [attempt.id],
    );
    const runningRow = running.rows[0];
    if (runningRow === undefined) {
      return { claimed: false, code: 'NOT_RUNNABLE', attempt: null } as const;
    }
    return { claimed: true, attempt: toAgentAttempt(runningRow) } as const;
  });
}

async function hasJudgeAttempts(client: SqlClient, runId: string): Promise<boolean> {
  const result = await client.query<{ present: number }>(
    `SELECT 1 AS present FROM agent_attempts
     WHERE run_id = $1 AND stage = 'JUDGE'
     LIMIT 1`,
    [runId],
  );
  return result.rows.length > 0;
}

async function latestAdvocateAttemptsAreCompleted(
  client: SqlClient,
  runId: string,
): Promise<boolean> {
  const result = await client.query<{ agents: number; completed: number }>(
    `SELECT count(*)::integer AS agents,
            count(*) FILTER (WHERE status = 'COMPLETED')::integer AS completed
     FROM (
       SELECT DISTINCT ON (agent_key) agent_key, status
       FROM agent_attempts
       WHERE run_id = $1 AND stage = 'ADVOCATE'
       ORDER BY agent_key, attempt_number DESC
     ) latest`,
    [runId],
  );
  const row = result.rows[0]!;
  return row.agents === 4 && row.completed === 4;
}

/**
 * Creates the three judge attempts exactly once. It locks the run row, checks
 * the advocate gate and that no judge attempt exists yet, then inserts all
 * three in the same transaction. Two callers finishing the last two advocates
 * together therefore produce exactly three judge attempts.
 */
export async function createJudgeAttemptsIfReady(
  database: Database,
  input: CreateJudgeAttemptsIfReadyInput,
): Promise<CreateJudgeAttemptsIfReadyResult> {
  return database.transaction(async (tx) => {
    const locked = await tx.query<{ id: string }>(
      `SELECT id FROM runs WHERE id = $1 FOR UPDATE`,
      [input.runId],
    );
    if (locked.rows[0] === undefined) {
      return { created: false } as const;
    }
    if (await hasJudgeAttempts(tx, input.runId)) {
      return { created: false } as const;
    }
    if (!(await latestAdvocateAttemptsAreCompleted(tx, input.runId))) {
      return { created: false } as const;
    }

    const attempts: AgentAttemptRecord[] = [];
    for (const judgeKey of JUDGE_KEYS) {
      attempts.push(
        await insertAttemptRow(tx, {
          runId: input.runId,
          agentKey: judgeKey,
          stage: 'JUDGE',
          attemptNumber: 1,
          retryOfAttemptId: null,
          inputSnapshot: input.judgeSnapshots[judgeKey],
        }),
      );
    }
    return { created: true, attempts } as const;
  });
}

/**
 * Sets runs.completed_at once, and only when every judge's latest attempt is
 * COMPLETED. It never combines the verdicts.
 */
export async function markRunCompletedIfJudgesCompleted(
  database: Database,
  runId: string,
): Promise<boolean> {
  return database.transaction(async (tx) => {
    const locked = await tx.query<{ completed_at: Date | null }>(
      `SELECT completed_at FROM runs WHERE id = $1 FOR UPDATE`,
      [runId],
    );
    const run = locked.rows[0];
    if (run === undefined || run.completed_at !== null) {
      return false;
    }

    const latest = await tx.query<{ agent_key: string; status: string }>(
      `SELECT DISTINCT ON (agent_key) agent_key, status
       FROM agent_attempts
       WHERE run_id = $1 AND stage = 'JUDGE'
       ORDER BY agent_key, attempt_number DESC`,
      [runId],
    );
    const completed = new Set(
      latest.rows.filter((row) => row.status === 'COMPLETED').map((row) => row.agent_key),
    );
    if (!JUDGE_KEYS.every((judgeKey) => completed.has(judgeKey))) {
      return false;
    }

    await tx.query(`UPDATE runs SET completed_at = CURRENT_TIMESTAMP WHERE id = $1`, [runId]);
    return true;
  });
}

/**
 * Startup recovery: every leftover PENDING or RUNNING attempt becomes FAILED
 * with code INTERRUPTED. Finished attempts are not touched. Returns how many
 * attempts were changed.
 */
export async function failUnfinishedAttempts(database: Database): Promise<number> {
  const result = await database.query<{ id: string }>(
    `UPDATE agent_attempts
     SET status = 'FAILED',
         failure_code = $1,
         failure_summary = $2,
         finished_at = CURRENT_TIMESTAMP
     WHERE status IN ('PENDING', 'RUNNING')
     RETURNING id`,
    [INTERRUPTED_FAILURE_CODE, INTERRUPTED_FAILURE_SUMMARY],
  );
  return result.rows.length;
}

/**
 * Runs whose four latest advocate attempts are all COMPLETED and that have no
 * judge attempt at all. After a crash in the gap before the judge stage, these
 * need interrupted judge attempts so the user can retry them.
 */
export async function listRunsAwaitingJudgeStage(
  client: SqlClient,
): Promise<readonly string[]> {
  const result = await client.query<{ id: string }>(
    `SELECT r.id
     FROM runs r
     WHERE r.completed_at IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM agent_attempts j
         WHERE j.run_id = r.id AND j.stage = 'JUDGE'
       )
       AND (
         SELECT count(*)::integer
         FROM (
           SELECT DISTINCT ON (agent_key) agent_key, status
           FROM agent_attempts a
           WHERE a.run_id = r.id AND a.stage = 'ADVOCATE'
           ORDER BY agent_key, attempt_number DESC
         ) latest
         WHERE latest.status = 'COMPLETED'
       ) = 4
     ORDER BY r.created_at, r.id`,
  );
  return result.rows.map((row) => row.id);
}

export async function retryFailedAttempt(
  database: Database,
  input: RetryFailedAttemptInput,
): Promise<RetryFailedAttemptResult> {
  try {
    return await database.transaction(async (tx) => {
      const runResult = await tx.query<{ run_id: string }>(
        `SELECT r.id AS run_id
         FROM runs r
         JOIN agent_attempts a ON a.run_id = r.id
         WHERE a.id = $1
         FOR UPDATE OF r`,
        [input.attemptId],
      );
      if (runResult.rows[0] === undefined) {
        return {
          ok: false,
          code: 'ATTEMPT_NOT_FOUND',
          message: ATTEMPT_NOT_FOUND_MESSAGE,
        } as const;
      }

      const existingResult = await tx.query<AgentAttemptRow>(
        `SELECT ${ATTEMPT_COLUMNS} FROM agent_attempts WHERE id = $1`,
        [input.attemptId],
      );
      const row = existingResult.rows[0];
      if (row === undefined) {
        return {
          ok: false,
          code: 'ATTEMPT_NOT_FOUND',
          message: ATTEMPT_NOT_FOUND_MESSAGE,
        } as const;
      }
      const existing = toAgentAttempt(row);

      const latestResult = await tx.query<AgentAttemptRow>(
        `SELECT ${ATTEMPT_COLUMNS} FROM agent_attempts
         WHERE run_id = $1 AND agent_key = $2
         ORDER BY attempt_number DESC
         LIMIT 1`,
        [existing.runId, existing.agentKey],
      );
      const latest = toAgentAttempt(latestResult.rows[0]!);
      if (latest.id !== existing.id) {
        return {
          ok: false,
          code: 'ATTEMPT_NOT_LATEST',
          message: ATTEMPT_NOT_LATEST_MESSAGE,
        } as const;
      }
      if (existing.status !== 'FAILED') {
        return {
          ok: false,
          code: 'ATTEMPT_NOT_FAILED',
          message: ATTEMPT_NOT_FAILED_MESSAGE,
        } as const;
      }

      if (input.dailyLimit !== undefined) {
        const usage = await getTodayModelCallUsage(tx);
        if (usage.calls >= input.dailyLimit) {
          return {
            ok: false,
            code: 'DAILY_LIMIT',
            message: DAILY_LIMIT_MESSAGE,
          } as const;
        }
      }

      const attempt = await insertAttemptRow(tx, {
        runId: existing.runId,
        agentKey: existing.agentKey,
        stage: existing.stage,
        attemptNumber: existing.attemptNumber + 1,
        retryOfAttemptId: existing.id,
        inputSnapshot: existing.inputSnapshot,
      });
      return { ok: true, attempt } as const;
    });
  } catch (error) {
    if (isUniqueViolation(error, 'runs_one_active_idx')) {
      return { ok: false, code: 'ACTIVE_RUN', message: ACTIVE_RUN_MESSAGE };
    }
    throw error;
  }
}
