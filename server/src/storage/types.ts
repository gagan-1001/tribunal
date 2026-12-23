export const ADVOCATE_KEYS = [
  'jon-snow',
  'tyrion-lannister',
  'daenerys-targaryen',
  'grey-worm',
] as const;

export type AdvocateKey = (typeof ADVOCATE_KEYS)[number];

export const JUDGE_KEYS = ['judge-a', 'judge-b', 'judge-c'] as const;

export type JudgeKey = (typeof JUDGE_KEYS)[number];

export const AGENT_KEYS = [...ADVOCATE_KEYS, ...JUDGE_KEYS] as const;

export type AgentKey = (typeof AGENT_KEYS)[number];

export const TRIBUNAL_VERSIONS = [1, 2] as const;

export type TribunalVersion = (typeof TRIBUNAL_VERSIONS)[number];

export function isTribunalVersion(value: unknown): value is TribunalVersion {
  return value === 1 || value === 2;
}

/** Existing rows and the previously deployed code keep working as version 1. */
export const DEFAULT_TRIBUNAL_VERSION: TribunalVersion = 1;

export type AttemptStage = 'ADVOCATE' | 'JUDGE';

export type AttemptStatus = 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';

export const ACTIVE_RUN_MESSAGE =
  'Another run is active. It must finish or stop before another run or retry can start.';

export const DAILY_LIMIT_FAILURE_CODE = 'DAILY_LIMIT';
export const DAILY_LIMIT_FAILURE_SUMMARY = 'Daily model call limit reached';
export const DAILY_LIMIT_MESSAGE = 'Daily model call limit reached. Try again after 00:00 UTC.';
export const INTERRUPTED_FAILURE_CODE = 'INTERRUPTED';
export const INTERRUPTED_FAILURE_SUMMARY = 'Failed: interrupted';

export const ATTEMPT_NOT_FOUND_MESSAGE = 'The agent attempt was not found.';
export const ATTEMPT_NOT_FAILED_MESSAGE = 'Only a failed attempt can be retried.';
export const ATTEMPT_NOT_LATEST_MESSAGE =
  "Only this agent's latest attempt can be retried, and only if it is FAILED.";

export interface InputSnapshot {
  readonly modelId: string;
  readonly profileId: string;
  readonly chargeSheetId: string;
  readonly messages: readonly {
    readonly role: string;
    readonly content: string;
  }[];
  readonly responseSchema: Readonly<Record<string, unknown>>;
  readonly generationSettings: Readonly<Record<string, unknown>>;
}

export interface ChargeSheetInput {
  readonly caseId: string;
  readonly title: string;
  readonly source: string;
  readonly defendant: string;
  readonly affectedParty: string;
  readonly act: string;
  readonly question: string;
  readonly allowedVerdicts: readonly string[];
  readonly judgmentType: string;
  readonly agreedFacts: readonly string[];
  readonly openQuestions: readonly string[];
  readonly noteToJudges: string;
  readonly evidenceRules: readonly string[];
  readonly exclusions: readonly string[];
}

export interface StoredChargeSheet extends ChargeSheetInput {
  readonly id: string;
  readonly createdAt: Date;
}

export interface RunRecord {
  readonly id: string;
  readonly chargeSheetId: string;
  readonly version: TribunalVersion;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly startedAt: Date | null;
  readonly completedAt: Date | null;
}

/** One entry of the newest-first run list. It never contains a verdict. */
export interface RunSummaryRecord {
  readonly id: string;
  readonly version: TribunalVersion;
  readonly title: string;
  readonly stage: 'ADVOCATE' | 'JUDGE' | 'COMPLETED';
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly startedAt: Date | null;
  readonly completedAt: Date | null;
}

export interface AgentAttemptRecord {
  readonly id: string;
  readonly runId: string;
  readonly agentKey: AgentKey;
  readonly stage: AttemptStage;
  readonly attemptNumber: number;
  readonly retryOfAttemptId: string | null;
  readonly status: AttemptStatus;
  readonly inputSnapshot: InputSnapshot;
  readonly rawResponse: string | null;
  readonly parsedOutput: Record<string, unknown> | null;
  readonly failureCode: string | null;
  readonly failureSummary: string | null;
  readonly failureDetails: Record<string, unknown> | null;
  readonly providerMetadata: Record<string, unknown> | null;
  readonly createdAt: Date;
  readonly startedAt: Date | null;
  readonly providerCallStartedAt: Date | null;
  readonly finishedAt: Date | null;
}

export interface ModelCallUsageRecord {
  readonly dayUtc: string;
  readonly calls: number;
  readonly updatedAt: Date;
}

export interface StartRunInput {
  readonly chargeSheetId: string;
  /** Defaults to version 1 for existing callers and the deployed code. */
  readonly version?: TribunalVersion;
  readonly advocateSnapshots: Readonly<Record<AdvocateKey, InputSnapshot>>;
}

export type StartRunResult =
  | {
      readonly ok: true;
      readonly run: RunRecord;
      readonly attempts: readonly AgentAttemptRecord[];
    }
  | {
      readonly ok: false;
      readonly code: 'ACTIVE_RUN';
      readonly message: string;
    };

export interface CreateJudgeAttemptsInput {
  readonly runId: string;
  readonly judgeSnapshots: Readonly<Record<JudgeKey, InputSnapshot>>;
}

export interface RetryFailedAttemptInput {
  readonly attemptId: string;
  /** When set, a retry is refused if the UTC day has no calls left. */
  readonly dailyLimit?: number;
}

export type RetryFailedAttemptResult =
  | {
      readonly ok: true;
      readonly attempt: AgentAttemptRecord;
    }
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

export interface MarkAttemptCompletedInput {
  readonly rawResponse: string;
  readonly parsedOutput: Record<string, unknown>;
  readonly providerMetadata?: Record<string, unknown>;
}

export interface MarkAttemptFailedInput {
  readonly failureCode: string;
  readonly failureSummary: string;
  readonly failureDetails?: Record<string, unknown>;
  readonly rawResponse?: string;
  readonly providerMetadata?: Record<string, unknown>;
}

export interface ClaimModelCallResult {
  readonly claimed: boolean;
  readonly calls: number;
  readonly dayUtc: string;
}

export interface ClaimAttemptCallInput {
  readonly attemptId: string;
  readonly dailyLimit: number;
}

export type ClaimAttemptCallResult =
  | { readonly claimed: true; readonly attempt: AgentAttemptRecord }
  | {
      readonly claimed: false;
      readonly code: 'DAILY_LIMIT';
      readonly attempt: AgentAttemptRecord;
    }
  | {
      readonly claimed: false;
      readonly code: 'NOT_RUNNABLE';
      readonly attempt: AgentAttemptRecord | null;
    };

export interface CreateJudgeAttemptsIfReadyInput {
  readonly runId: string;
  readonly judgeSnapshots: Readonly<Record<JudgeKey, InputSnapshot>>;
}

export type CreateJudgeAttemptsIfReadyResult =
  | { readonly created: true; readonly attempts: readonly AgentAttemptRecord[] }
  | { readonly created: false };

