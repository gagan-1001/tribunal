import type {
  AgentStage,
  AgentView,
  AttemptAuditView,
  AttemptView,
  RunStage,
  RunSummaryView,
  RunView,
  StoredChargeSheetView,
} from '../../../shared/api.js';
import { ADVOCATE_INFO, JUDGE_INFO } from '../profiles/index.js';
import {
  AGENT_KEYS,
  JUDGE_KEYS,
  type AgentAttemptRecord,
  type AgentKey,
  type AdvocateKey,
  type JudgeKey,
  type RunRecord,
  type RunSummaryRecord,
  type StoredChargeSheet,
} from '../storage/types.js';

function iso(date: Date): string {
  return date.toISOString();
}

function isoOrNull(date: Date | null): string | null {
  return date === null ? null : iso(date);
}

function isJudgeKey(key: AgentKey): key is JudgeKey {
  return (JUDGE_KEYS as readonly string[]).includes(key);
}

function agentName(key: AgentKey): string {
  return isJudgeKey(key) ? JUDGE_INFO[key].name : ADVOCATE_INFO[key as AdvocateKey].name;
}

function agentStage(key: AgentKey): AgentStage {
  return isJudgeKey(key) ? 'JUDGE' : 'ADVOCATE';
}

/** The provider-reported model, kept only when it is real text. */
function modelUsed(attempt: AgentAttemptRecord | undefined): string | null {
  const used = attempt?.providerMetadata?.['modelUsed'];
  return typeof used === 'string' && used !== '' ? used : null;
}

/** Plain messages for every rule a failed answer broke; never a repaired answer. */
function brokenRules(details: Readonly<Record<string, unknown>> | null): string[] {
  const errors = details?.['errors'];
  if (!Array.isArray(errors)) {
    return [];
  }
  const rules: string[] = [];
  for (const entry of errors) {
    if (typeof entry === 'string') {
      rules.push(entry);
      continue;
    }
    if (entry !== null && typeof entry === 'object') {
      const message = (entry as Record<string, unknown>)['message'];
      if (typeof message === 'string') {
        rules.push(message);
      }
    }
  }
  return rules;
}

export function toAttemptView(attempt: AgentAttemptRecord): AttemptView {
  const completed = attempt.status === 'COMPLETED';
  const failed = attempt.status === 'FAILED';
  return {
    id: attempt.id,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    retryOfAttemptId: attempt.retryOfAttemptId,
    createdAt: iso(attempt.createdAt),
    startedAt: isoOrNull(attempt.startedAt),
    providerCallStartedAt: isoOrNull(attempt.providerCallStartedAt),
    finishedAt: isoOrNull(attempt.finishedAt),
    failureCode: failed ? attempt.failureCode : null,
    failureSummary: failed ? attempt.failureSummary : null,
    brokenRules: failed ? brokenRules(attempt.failureDetails) : [],
    modelRequested: attempt.inputSnapshot.modelId,
    modelUsed: modelUsed(attempt),
    result: completed ? attempt.parsedOutput : null,
  };
}

export function toStoredChargeSheetView(chargeSheet: StoredChargeSheet): StoredChargeSheetView {
  return {
    id: chargeSheet.id,
    caseId: chargeSheet.caseId,
    title: chargeSheet.title,
    source: chargeSheet.source,
    defendant: chargeSheet.defendant,
    affectedParty: chargeSheet.affectedParty,
    act: chargeSheet.act,
    question: chargeSheet.question,
    allowedVerdicts: chargeSheet.allowedVerdicts as StoredChargeSheetView['allowedVerdicts'],
    judgmentType: chargeSheet.judgmentType,
    agreedFacts: chargeSheet.agreedFacts,
    openQuestions: chargeSheet.openQuestions,
    noteToJudges: chargeSheet.noteToJudges,
    evidenceRules: chargeSheet.evidenceRules,
    exclusions: chargeSheet.exclusions,
    createdAt: iso(chargeSheet.createdAt),
  };
}

export interface RunViewInput {
  readonly run: RunRecord;
  readonly chargeSheet: StoredChargeSheet;
  readonly attempts: readonly AgentAttemptRecord[];
  /** The one active run, if any. It may be this run. */
  readonly activeRunId: string | null;
  /** True when today's model-call limit leaves no room for a retry. */
  readonly quotaExhausted: boolean;
}

export function toRunView(input: RunViewInput): RunView {
  const { run, attempts } = input;
  const stage: RunStage =
    run.completedAt !== null
      ? 'COMPLETED'
      : attempts.some((attempt) => attempt.stage === 'JUDGE')
        ? 'JUDGE'
        : 'ADVOCATE';

  const agents: AgentView[] = AGENT_KEYS.map((agentKey) => {
    const history = attempts
      .filter((attempt) => attempt.agentKey === agentKey)
      .sort((left, right) => left.attemptNumber - right.attemptNumber);
    const latest = history[history.length - 1];
    // This run being active (for example while another agent is retried) does
    // not block a retry. Only a different active run does.
    const differentRunActive =
      input.activeRunId !== null && input.activeRunId !== run.id;
    const canRetry =
      latest?.status === 'FAILED' && !differentRunActive && !input.quotaExhausted;
    return {
      id: agentKey,
      name: agentName(agentKey),
      stage: agentStage(agentKey),
      status: latest?.status ?? 'NOT_STARTED',
      canRetry,
      modelRequested: latest?.inputSnapshot.modelId ?? null,
      modelUsed: modelUsed(latest),
      attempts: history.map(toAttemptView),
    };
  });

  return {
    id: run.id,
    version: run.version,
    stage,
    active: run.isActive,
    createdAt: iso(run.createdAt),
    startedAt: isoOrNull(run.startedAt),
    completedAt: isoOrNull(run.completedAt),
    chargeSheet: toStoredChargeSheetView(input.chargeSheet),
    agents,
  };
}

export function toRunSummaryView(run: RunSummaryRecord): RunSummaryView {
  return {
    id: run.id,
    version: run.version,
    title: run.title,
    stage: run.stage,
    active: run.isActive,
    createdAt: iso(run.createdAt),
    startedAt: isoOrNull(run.startedAt),
    completedAt: isoOrNull(run.completedAt),
  };
}

export function toAttemptAudit(attempt: AgentAttemptRecord): AttemptAuditView {
  return {
    id: attempt.id,
    runId: attempt.runId,
    agentKey: attempt.agentKey,
    stage: attempt.stage,
    attemptNumber: attempt.attemptNumber,
    retryOfAttemptId: attempt.retryOfAttemptId,
    status: attempt.status,
    createdAt: iso(attempt.createdAt),
    startedAt: isoOrNull(attempt.startedAt),
    providerCallStartedAt: isoOrNull(attempt.providerCallStartedAt),
    finishedAt: isoOrNull(attempt.finishedAt),
    input: {
      modelId: attempt.inputSnapshot.modelId,
      profileId: attempt.inputSnapshot.profileId,
      chargeSheetId: attempt.inputSnapshot.chargeSheetId,
      messages: attempt.inputSnapshot.messages,
      responseSchema: attempt.inputSnapshot.responseSchema,
      generationSettings: attempt.inputSnapshot.generationSettings,
    },
    rawResponse: attempt.rawResponse,
    providerMetadata: attempt.providerMetadata,
    failure:
      attempt.failureCode === null
        ? null
        : {
            code: attempt.failureCode,
            summary: attempt.failureSummary ?? '',
            details: attempt.failureDetails,
          },
    result: attempt.status === 'COMPLETED' ? attempt.parsedOutput : null,
  };
}
