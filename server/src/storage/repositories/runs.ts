import type { Database, SqlClient } from '../database.js';
import { isUniqueViolation } from '../errors.js';
import { RUN_COLUMNS, type RunRow } from '../rows.js';
import {
  ACTIVE_RUN_MESSAGE,
  ADVOCATE_KEYS,
  DEFAULT_TRIBUNAL_VERSION,
  type AgentAttemptRecord,
  type ChargeSheetInput,
  type InputSnapshot,
  type AdvocateKey,
  type RunRecord,
  type RunSummaryRecord,
  type StartRunInput,
  type StartRunResult,
  type TribunalVersion,
} from '../types.js';
import { saveChargeSheet } from './charge-sheets.js';
import { insertAttemptRow } from './insert-attempt.js';

export function toRunRecord(row: RunRow): RunRecord {
  return {
    id: row.id,
    chargeSheetId: row.charge_sheet_id,
    // The database constraint allows only 1 or 2.
    version: row.version as TribunalVersion,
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

/** The one active run, if any. At most one can be active by database constraint. */
export async function getActiveRunId(client: SqlClient): Promise<string | null> {
  const result = await client.query<{ id: string }>(
    `SELECT id FROM runs WHERE is_active ORDER BY created_at, id LIMIT 1`,
  );
  return result.rows[0]?.id ?? null;
}

async function insertRunWithAdvocateAttempts(
  tx: SqlClient,
  input: StartRunInput,
): Promise<{
  readonly run: RunRecord;
  readonly attempts: readonly AgentAttemptRecord[];
}> {
  const runResult = await tx.query<RunRow>(
    `INSERT INTO runs (charge_sheet_id, version, started_at)
     VALUES ($1, $2, CURRENT_TIMESTAMP)
     RETURNING ${RUN_COLUMNS}`,
    [input.chargeSheetId, input.version ?? DEFAULT_TRIBUNAL_VERSION],
  );
  const run = toRunRecord(runResult.rows[0]!);
  const attempts: AgentAttemptRecord[] = [];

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
  return { run: refreshed!, attempts };
}

export async function startRun(
  database: Database,
  input: StartRunInput,
): Promise<StartRunResult> {
  try {
    return await database.transaction(async (tx) => {
      const { run, attempts } = await insertRunWithAdvocateAttempts(tx, input);
      return { ok: true, run, attempts } as const;
    });
  } catch (error) {
    if (isUniqueViolation(error, 'runs_one_active_idx')) {
      return { ok: false, code: 'ACTIVE_RUN', message: ACTIVE_RUN_MESSAGE };
    }
    throw error;
  }
}

export interface StartRunWithChargeSheetInput {
  readonly chargeSheet: ChargeSheetInput;
  readonly version: TribunalVersion;
  readonly buildAdvocateSnapshots: (
    chargeSheetId: string,
  ) => Readonly<Record<AdvocateKey, InputSnapshot>>;
}

/**
 * Saves the charge sheet, the run and the four advocate attempts in one
 * transaction. A refusal (another active run) rolls everything back, so no
 * charge sheet or attempt is left behind.
 */
export async function startRunWithChargeSheet(
  database: Database,
  input: StartRunWithChargeSheetInput,
): Promise<StartRunResult> {
  try {
    return await database.transaction(async (tx) => {
      const stored = await saveChargeSheet(tx, input.chargeSheet);
      const { run, attempts } = await insertRunWithAdvocateAttempts(tx, {
        chargeSheetId: stored.id,
        version: input.version,
        advocateSnapshots: input.buildAdvocateSnapshots(stored.id),
      });
      return { ok: true, run, attempts } as const;
    });
  } catch (error) {
    if (isUniqueViolation(error, 'runs_one_active_idx')) {
      return { ok: false, code: 'ACTIVE_RUN', message: ACTIVE_RUN_MESSAGE };
    }
    throw error;
  }
}

interface RunSummaryRow {
  readonly id: string;
  readonly version: number;
  readonly title: string;
  readonly stage: 'ADVOCATE' | 'JUDGE' | 'COMPLETED';
  readonly is_active: boolean;
  readonly created_at: Date;
  readonly started_at: Date | null;
  readonly completed_at: Date | null;
}

/**
 * The newest runs, newest first, with no verdict or advocate/judge output.
 * The stage is derived the same way as the run view.
 */
export async function listRecentRuns(
  client: SqlClient,
  limit = 20,
): Promise<readonly RunSummaryRecord[]> {
  const result = await client.query<RunSummaryRow>(
    `SELECT r.id,
            r.version,
            c.title,
            r.is_active,
            r.created_at,
            r.started_at,
            r.completed_at,
            CASE
              WHEN r.completed_at IS NOT NULL THEN 'COMPLETED'
              WHEN EXISTS (
                SELECT 1 FROM agent_attempts a
                WHERE a.run_id = r.id AND a.stage = 'JUDGE'
              ) THEN 'JUDGE'
              ELSE 'ADVOCATE'
            END AS stage
     FROM runs r
     JOIN charge_sheets c ON c.id = r.charge_sheet_id
     ORDER BY r.created_at DESC, r.id DESC
     LIMIT $1`,
    [limit],
  );
  return result.rows.map((row) => ({
    id: row.id,
    version: row.version as TribunalVersion,
    title: row.title,
    stage: row.stage,
    isActive: row.is_active,
    createdAt: row.created_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
  }));
}
