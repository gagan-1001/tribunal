import type { Database } from '../storage/database.js';
import type { RetryAttemptOutcome, StartRunOutcome } from '../workflow/types.js';

/**
 * The workflow capabilities the HTTP layer needs. TribunalWorkflow satisfies
 * this, and tests can supply a small stub.
 */
export interface HttpWorkflow {
  startRun(input: unknown): Promise<StartRunOutcome>;
  retryAttempt(attemptId: string): Promise<RetryAttemptOutcome>;
}

export interface ApiOptions {
  readonly workflow: HttpWorkflow;
  readonly database: Database;
  readonly dailyModelCallLimit: number;
  /** The version 1 model, shown with the case information. */
  readonly versionOneModel: string;
}
