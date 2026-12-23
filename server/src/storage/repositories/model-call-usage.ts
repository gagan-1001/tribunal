import type { SqlClient } from '../database.js';
import type { ModelCallUsageRow } from '../rows.js';
import type { ClaimModelCallResult, ModelCallUsageRecord } from '../types.js';

export async function claimModelCall(
  client: SqlClient,
  dailyLimit: number,
): Promise<ClaimModelCallResult> {
  const claimed = await client.query<{ day_utc: string; calls: number }>(
    `INSERT INTO model_call_usage (day_utc, calls, updated_at)
     SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date, 1, CURRENT_TIMESTAMP
     WHERE $1::integer >= 1
     ON CONFLICT (day_utc) DO UPDATE
     SET calls = model_call_usage.calls + 1,
         updated_at = CURRENT_TIMESTAMP
     WHERE model_call_usage.calls < $1::integer
     RETURNING day_utc::text AS day_utc, calls`,
    [dailyLimit],
  );
  const claimedRow = claimed.rows[0];
  if (claimedRow !== undefined) {
    return { claimed: true, calls: claimedRow.calls, dayUtc: claimedRow.day_utc };
  }

  const current = await client.query<{ day_utc: string; calls: number }>(
    `SELECT
       (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date::text AS day_utc,
       COALESCE(
         (SELECT calls FROM model_call_usage
          WHERE day_utc = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date),
         0
       )::integer AS calls`,
  );
  const currentRow = current.rows[0]!;
  return { claimed: false, calls: currentRow.calls, dayUtc: currentRow.day_utc };
}

/** Reads the stored count for the current UTC day without claiming a call. */
export async function getTodayModelCallUsage(
  client: SqlClient,
): Promise<{ readonly dayUtc: string; readonly calls: number }> {
  const result = await client.query<{ day_utc: string; calls: number }>(
    `SELECT
       (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date::text AS day_utc,
       COALESCE(
         (SELECT calls FROM model_call_usage
          WHERE day_utc = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date),
         0
       )::integer AS calls`,
  );
  const row = result.rows[0]!;
  return { dayUtc: row.day_utc, calls: row.calls };
}

export async function getModelCallUsage(
  client: SqlClient,
  dayUtc: string,
): Promise<ModelCallUsageRecord | null> {
  const result = await client.query<{ day_utc: string; calls: number; updated_at: Date }>(
    `SELECT day_utc::text AS day_utc, calls, updated_at
     FROM model_call_usage
     WHERE day_utc = $1::date`,
    [dayUtc],
  );
  const row = result.rows[0];
  if (row === undefined) {
    return null;
  }
  return {
    dayUtc: row.day_utc,
    calls: row.calls,
    updatedAt: row.updated_at,
  };
}

export type { ModelCallUsageRow };
