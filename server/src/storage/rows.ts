import type {
  AgentAttemptRecord,
  AttemptStage,
  AttemptStatus,
  StoredChargeSheet,
} from './types.js';

export interface ChargeSheetRow {
  readonly id: string;
  readonly case_id: string;
  readonly title: string;
  readonly source: string;
  readonly defendant: string;
  readonly affected_party: string;
  readonly act: string;
  readonly question: string;
  readonly allowed_verdicts: string[];
  readonly judgment_type: string;
  readonly agreed_facts: string[];
  readonly open_questions: string[];
  readonly note_to_judges: string;
  readonly evidence_rules: string[];
  readonly exclusions: string[];
  readonly created_at: Date;
}

export interface RunRow {
  readonly id: string;
  readonly charge_sheet_id: string;
  readonly version: number;
  readonly is_active: boolean;
  readonly created_at: Date;
  readonly started_at: Date | null;
  readonly completed_at: Date | null;
}

export interface AgentAttemptRow {
  readonly id: string;
  readonly run_id: string;
  readonly agent_key: string;
  readonly stage: AttemptStage;
  readonly attempt_number: number;
  readonly retry_of_attempt_id: string | null;
  readonly status: AttemptStatus;
  readonly input_snapshot: AgentAttemptRecord['inputSnapshot'];
  readonly raw_response: string | null;
  readonly parsed_output: Record<string, unknown> | null;
  readonly failure_code: string | null;
  readonly failure_summary: string | null;
  readonly failure_details: Record<string, unknown> | null;
  readonly provider_metadata: Record<string, unknown> | null;
  readonly created_at: Date;
  readonly started_at: Date | null;
  readonly provider_call_started_at: Date | null;
  readonly finished_at: Date | null;
}

export interface ModelCallUsageRow {
  readonly day_utc: string;
  readonly calls: number;
  readonly updated_at: Date;
}

export const CHARGE_SHEET_COLUMNS = `
  id, case_id, title, source, defendant, affected_party, act, question,
  allowed_verdicts, judgment_type, agreed_facts, open_questions,
  note_to_judges, evidence_rules, exclusions, created_at
`;

export const RUN_COLUMNS = `
  id, charge_sheet_id, version, is_active, created_at, started_at, completed_at
`;

export const ATTEMPT_COLUMNS = `
  id, run_id, agent_key, stage, attempt_number, retry_of_attempt_id, status,
  input_snapshot, raw_response, parsed_output, failure_code, failure_summary,
  failure_details, provider_metadata, created_at, started_at,
  provider_call_started_at, finished_at
`;

export function toStoredChargeSheet(row: ChargeSheetRow): StoredChargeSheet {
  return {
    id: row.id,
    caseId: row.case_id,
    title: row.title,
    source: row.source,
    defendant: row.defendant,
    affectedParty: row.affected_party,
    act: row.act,
    question: row.question,
    allowedVerdicts: row.allowed_verdicts,
    judgmentType: row.judgment_type,
    agreedFacts: row.agreed_facts,
    openQuestions: row.open_questions,
    noteToJudges: row.note_to_judges,
    evidenceRules: row.evidence_rules,
    exclusions: row.exclusions,
    createdAt: row.created_at,
  };
}

export function toAgentAttempt(row: AgentAttemptRow): AgentAttemptRecord {
  return {
    id: row.id,
    runId: row.run_id,
    agentKey: row.agent_key as AgentAttemptRecord['agentKey'],
    stage: row.stage,
    attemptNumber: row.attempt_number,
    retryOfAttemptId: row.retry_of_attempt_id,
    status: row.status,
    inputSnapshot: row.input_snapshot,
    rawResponse: row.raw_response,
    parsedOutput: row.parsed_output,
    failureCode: row.failure_code,
    failureSummary: row.failure_summary,
    failureDetails: row.failure_details,
    providerMetadata: row.provider_metadata,
    createdAt: row.created_at,
    startedAt: row.started_at,
    providerCallStartedAt: row.provider_call_started_at,
    finishedAt: row.finished_at,
  };
}
