import type { ModelClient } from '../model/types.js';
import type { LoadedProfiles } from '../profiles/index.js';
import type { Database } from '../storage/database.js';
import type { AgentAttemptRecord, RunRecord } from '../storage/types.js';
import type { ChargeSheetValidationIssue } from '../validation/charge-sheet.js';

/** One full Tribunal run makes seven model calls: four advocates and three judges. */
export const MIN_MODEL_CALLS_PER_RUN = 7;

export const INVALID_FORMAT_FAILURE_CODE = 'INVALID_FORMAT';
export const INVALID_FORMAT_FAILURE_SUMMARY =
  'Failed: the answer did not follow the required format.';
export const UNEXPECTED_FAILURE_CODE = 'UNEXPECTED_ERROR';
export const UNEXPECTED_FAILURE_SUMMARY = 'Failed: unexpected error';

export type WorkflowLogger = (message: string) => void;

export interface TribunalWorkflowOptions {
  readonly database: Database;
  readonly modelClient: ModelClient;
  /** The version 1 model, used by all seven participants in version 1. */
  readonly versionOneModelId: string;
  readonly dailyModelCallLimit: number;
  readonly profiles: LoadedProfiles;
  readonly log?: WorkflowLogger;
  /** Waits between repeats of a database step after a connection error. */
  readonly databaseRetryWaitsMs?: readonly number[];
}

export type StartRunOutcome =
  | {
      readonly ok: true;
      readonly run: RunRecord;
      readonly attempts: readonly AgentAttemptRecord[];
    }
  | {
      readonly ok: false;
      readonly code: 'INVALID_VERSION';
      readonly errors: readonly ChargeSheetValidationIssue[];
    }
  | {
      readonly ok: false;
      readonly code: 'INVALID_CHARGE_SHEET';
      readonly errors: readonly ChargeSheetValidationIssue[];
    }
  | {
      readonly ok: false;
      readonly code: 'ACTIVE_RUN' | 'DAILY_LIMIT';
      readonly message: string;
      readonly remaining?: number;
    };

export type RetryAttemptOutcome =
  | { readonly ok: true; readonly attempt: AgentAttemptRecord }
  | {
      readonly ok: false;
      readonly code:
        | 'ACTIVE_RUN'
        | 'ATTEMPT_NOT_FOUND'
        | 'ATTEMPT_NOT_FAILED'
        | 'ATTEMPT_NOT_LATEST'
        | 'DAILY_LIMIT';
      readonly message: string;
    };

export interface RecoveryReport {
  /** PENDING or RUNNING attempts marked FAILED with code INTERRUPTED. */
  readonly interruptedAttempts: number;
  /** Judge attempts created in the judge-stage gap and marked INTERRUPTED. */
  readonly interruptedJudgeAttempts: number;
}

export function notEnoughModelCallsMessage(remaining: number): string {
  return `Not enough model calls remain today (UTC) to start a run: a run needs ${MIN_MODEL_CALLS_PER_RUN} and ${remaining} remain. Try again after 00:00 UTC.`;
}
