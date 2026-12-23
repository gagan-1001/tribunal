import type { SqlClient } from '../database.js';
import {
  ATTEMPT_COLUMNS,
  toAgentAttempt,
  type AgentAttemptRow,
} from '../rows.js';
import type {
  AgentAttemptRecord,
  AgentKey,
  AttemptStage,
  InputSnapshot,
} from '../types.js';

export interface InsertAttemptRowInput {
  readonly runId: string;
  readonly agentKey: AgentKey;
  readonly stage: AttemptStage;
  readonly attemptNumber: number;
  readonly retryOfAttemptId: string | null;
  readonly inputSnapshot: InputSnapshot;
}

export async function insertAttemptRow(
  client: SqlClient,
  input: InsertAttemptRowInput,
): Promise<AgentAttemptRecord> {
  const result = await client.query<AgentAttemptRow>(
    `INSERT INTO agent_attempts (
       run_id, agent_key, stage, attempt_number, retry_of_attempt_id, status,
       input_snapshot
     ) VALUES ($1, $2, $3, $4, $5, 'PENDING', $6::jsonb)
     RETURNING ${ATTEMPT_COLUMNS}`,
    [
      input.runId,
      input.agentKey,
      input.stage,
      input.attemptNumber,
      input.retryOfAttemptId,
      JSON.stringify(input.inputSnapshot),
    ],
  );
  return toAgentAttempt(result.rows[0]!);
}
