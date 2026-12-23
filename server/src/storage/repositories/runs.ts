import type { Database, SqlClient } from '../database.js';
import { isUniqueViolation } from '../errors.js';
import { RUN_COLUMNS, type RunRow } from '../rows.js';
import {
  ACTIVE_RUN_MESSAGE,
  ADVOCATE_KEYS,
  type RunRecord,
  type StartRunInput,
  type StartRunResult,
} from '../types.js';
import { insertAttemptRow } from './insert-attempt.js';

export function toRunRecord(row: RunRow): RunRecord {
  return {
    id: row.id,
    chargeSheetId: row.charge_sheet_id,
    isActive: row.is_active,
    createdAt: row.created_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
  };
}

export async function getRun(client: SqlClient, runId: string): Promise<RunRecord | null> {
  const result = await client.query<RunRow>(
    `SELECT ${RUN_COLUMNS} FROM runs WHERE id = $1`,
    [runId],
  );
  const row = result.rows[0];
  return row === undefined ? null : toRunRecord(row);
}

export async function startRun(
  database: Database,
  input: StartRunInput,
): Promise<StartRunResult> {
  try {
    return await database.transaction(async (tx) => {
      const runResult = await tx.query<RunRow>(
        `INSERT INTO runs (charge_sheet_id, started_at)
         VALUES ($1, CURRENT_TIMESTAMP)
         RETURNING ${RUN_COLUMNS}`,
        [input.chargeSheetId],
      );
      const run = toRunRecord(runResult.rows[0]!);
      const attempts = [];

      for (const agentKey of ADVOCATE_KEYS) {
        attempts.push(
          await insertAttemptRow(tx, {
            runId: run.id,
            agentKey,
            stage: 'ADVOCATE',
            attemptNumber: 1,
            retryOfAttemptId: null,
            inputSnapshot: input.advocateSnapshots[agentKey],
          }),
        );
      }

      const refreshed = await getRun(tx, run.id);
      return { ok: true, run: refreshed!, attempts } as const;
    });
  } catch (error) {
    if (isUniqueViolation(error, 'runs_one_active_idx')) {
      return { ok: false, code: 'ACTIVE_RUN', message: ACTIVE_RUN_MESSAGE };
    }
    throw error;
  }
}
