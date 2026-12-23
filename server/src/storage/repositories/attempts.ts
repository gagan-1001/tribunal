import type { Database, SqlClient } from '../database.js';
import { isUniqueViolation } from '../errors.js';
import { ATTEMPT_COLUMNS, toAgentAttempt, type AgentAttemptRow } from '../rows.js';
import {
  ACTIVE_RUN_MESSAGE,
  ATTEMPT_NOT_FAILED_MESSAGE,
  ATTEMPT_NOT_FOUND_MESSAGE,
  ATTEMPT_NOT_LATEST_MESSAGE,
  type AgentAttemptRecord,
  type CreateJudgeAttemptsInput,
  type MarkAttemptCompletedInput,
  type MarkAttemptFailedInput,
  type RetryFailedAttemptInput,
  type RetryFailedAttemptResult,
} from '../types.js';
import { insertAttemptRow } from './insert-attempt.js';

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
