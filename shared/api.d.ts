// The HTTP contract shared by the server and the web app.
// This file is types only: it has no runtime code, so it is never bundled or
// emitted by the production build.

export type AllowedVerdict = 'JUSTIFIED' | 'NOT JUSTIFIED';

export type AdvocateId =
  | 'jon-snow'
  | 'tyrion-lannister'
  | 'daenerys-targaryen'
  | 'grey-worm';

export type JudgeId = 'judge-a' | 'judge-b' | 'judge-c';

export type AgentId = AdvocateId | JudgeId;

export type AgentStage = 'ADVOCATE' | 'JUDGE';

export type Side = 'Defense' | 'Prosecution';

export type AttemptStatus = 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';

/** An agent that has no attempt yet is shown as NOT_STARTED, never as a verdict. */
export type AgentStatus = AttemptStatus | 'NOT_STARTED';

export type RunStage = 'ADVOCATE' | 'JUDGE' | 'COMPLETED';

/** The charge sheet as submitted and as stored, without storage metadata. */
export interface ChargeSheet {
  readonly caseId: string;
  readonly title: string;
  readonly source: string;
  readonly defendant: string;
  readonly affectedParty: string;
  readonly act: string;
  readonly question: string;
  readonly allowedVerdicts: readonly AllowedVerdict[];
  readonly judgmentType: string;
  readonly agreedFacts: readonly string[];
  readonly openQuestions: readonly string[];
  readonly noteToJudges: string;
  readonly evidenceRules: readonly string[];
  readonly exclusions: readonly string[];
}

export interface ChargeSheetIssue {
  readonly field: string;
  readonly item?: number;
  readonly message: string;
}

export interface ChargeSheetTextLimits {
  readonly caseId: number;
  readonly title: number;
  readonly source: number;
  readonly defendant: number;
  readonly affectedParty: number;
  readonly act: number;
  readonly question: number;
  readonly judgmentType: number;
  readonly noteToJudges: number;
}

export interface ChargeSheetListLimit {
  readonly minItems: number;
  readonly maxItems: number;
  readonly maxItemLength: number;
}

export interface ChargeSheetListLimits {
  readonly agreedFacts: ChargeSheetListLimit;
  readonly openQuestions: ChargeSheetListLimit;
  readonly evidenceRules: ChargeSheetListLimit;
  readonly exclusions: ChargeSheetListLimit;
}

export interface ChargeSheetLimits {
  readonly text: ChargeSheetTextLimits;
  readonly lists: ChargeSheetListLimits;
}

export interface AdvocateSummary {
  readonly id: AdvocateId;
  readonly name: string;
  readonly side: Side;
}

export interface JudgeSummary {
  readonly id: JudgeId;
  readonly name: string;
  readonly philosophicalBasis: string;
}

/** GET /api/case */
export interface CaseInfo {
  readonly chargeSheet: ChargeSheet;
  readonly limits: ChargeSheetLimits;
  readonly notice: string;
  readonly advocates: readonly AdvocateSummary[];
  readonly judges: readonly JudgeSummary[];
}

export interface ApiErrorBody {
  readonly code: string;
  readonly message: string;
  /** Every faulty charge-sheet field, with a plain message. */
  readonly issues?: readonly ChargeSheetIssue[];
  /** The active run that caused an ACTIVE_RUN refusal. */
  readonly runId?: string;
}

export interface ApiErrorResponse {
  readonly error: ApiErrorBody;
}

/** POST /api/runs accepts one charge sheet. */
export type StartRunRequest = ChargeSheet;

/** 202 response to POST /api/runs. */
export interface StartRunAccepted {
  readonly runId: string;
}

/** One stored attempt, as shown in a run's history. Never includes the input. */
export interface AttemptView {
  readonly id: string;
  readonly attemptNumber: number;
  readonly status: AttemptStatus;
  readonly retryOfAttemptId: string | null;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly providerCallStartedAt: string | null;
  readonly finishedAt: string | null;
  readonly failureCode: string | null;
  readonly failureSummary: string | null;
  /** Rules the answer broke, as plain messages. Empty unless the attempt FAILED. */
  readonly brokenRules: readonly string[];
  /** The validated result, only when the attempt is COMPLETED. */
  readonly result: Readonly<Record<string, unknown>> | null;
}

export interface AgentView {
  readonly id: AgentId;
  readonly name: string;
  readonly stage: AgentStage;
  readonly status: AgentStatus;
  readonly canRetry: boolean;
  /** Every attempt for this agent, oldest first. Empty when not started. */
  readonly attempts: readonly AttemptView[];
}

export interface StoredChargeSheetView extends ChargeSheet {
  readonly id: string;
  readonly createdAt: string;
}

/** GET /api/runs/:id: the stored state, with no combined verdict anywhere. */
export interface RunView {
  readonly id: string;
  readonly stage: RunStage;
  readonly active: boolean;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly chargeSheet: StoredChargeSheetView;
  /** All seven agents in fixed order, including ones not started. */
  readonly agents: readonly AgentView[];
}

/** 202 response to POST /api/attempts/:id/retry. */
export interface RetryAccepted {
  readonly attempt: AttemptView;
}

export interface InputSnapshotView {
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

export interface AttemptFailureView {
  readonly code: string;
  readonly summary: string;
  readonly details: Readonly<Record<string, unknown>> | null;
}

/** GET /api/attempts/:id: the audit view of one stored attempt. */
export interface AttemptAuditView {
  readonly id: string;
  readonly runId: string;
  readonly agentKey: AgentId;
  readonly stage: AgentStage;
  readonly attemptNumber: number;
  readonly retryOfAttemptId: string | null;
  readonly status: AttemptStatus;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly providerCallStartedAt: string | null;
  readonly finishedAt: string | null;
  readonly input: InputSnapshotView;
  readonly rawResponse: string | null;
  readonly providerMetadata: Readonly<Record<string, unknown>> | null;
  readonly failure: AttemptFailureView | null;
  /** The validated result, only when the attempt is COMPLETED. */
  readonly result: Readonly<Record<string, unknown>> | null;
}
