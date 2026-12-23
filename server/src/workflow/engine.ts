import { modelForParticipant } from '../model/participants.js';
import { buildInputSnapshot } from '../model/snapshot.js';
import type { ModelCallMetadata, ModelCallResult, ModelClient } from '../model/types.js';
import { ADVOCATE_IDS, type AdvocateId } from '../profiles/index.js';
import {
  claimAttemptCall,
  completeRunningAttempt,
  createJudgeAttemptsIfReady,
  failRunningAttempt,
  failUnfinishedAttempt,
  failUnfinishedAttempts,
  getAttempt,
  listAttemptsForRun,
  listRunsAwaitingJudgeStage,
  markAttemptFailed,
  markRunCompletedIfJudgesCompleted,
  retryFailedAttempt,
} from '../storage/repositories/attempts.js';
import { getChargeSheet } from '../storage/repositories/charge-sheets.js';
import { getTodayModelCallUsage } from '../storage/repositories/model-call-usage.js';
import { getRun, startRunWithChargeSheet } from '../storage/repositories/runs.js';
import type { Database } from '../storage/database.js';
import {
  ADVOCATE_KEYS,
  INTERRUPTED_FAILURE_CODE,
  INTERRUPTED_FAILURE_SUMMARY,
  JUDGE_KEYS,
  isTribunalVersion,
  type AgentAttemptRecord,
  type AgentKey,
  type AdvocateKey,
  type InputSnapshot,
  type JudgeKey,
  type MarkAttemptFailedInput,
  type RunRecord,
  type StoredChargeSheet,
  type TribunalVersion,
} from '../storage/types.js';
import {
  validateChargeSheet,
  type AllowedVerdict,
  type ChargeSheet,
  type ChargeSheetValidationIssue,
} from '../validation/charge-sheet.js';
import {
  validateAdvocateOutput,
  validateAdvocateOutputValue,
  validateJudgeOutput,
  type AdvocateOutput,
} from '../validation/outputs.js';
import {
  INVALID_FORMAT_FAILURE_CODE,
  INVALID_FORMAT_FAILURE_SUMMARY,
  MIN_MODEL_CALLS_PER_RUN,
  UNEXPECTED_FAILURE_CODE,
  UNEXPECTED_FAILURE_SUMMARY,
  notEnoughModelCallsMessage,
  type RecoveryReport,
  type RetryAttemptOutcome,
  type StartRunOutcome,
  type TribunalWorkflowOptions,
  type WorkflowLogger,
} from './types.js';
import { withDatabaseRetry } from './database-retry.js';

type LatestAttempts = Partial<Record<AgentKey, AgentAttemptRecord>>;

function toChargeSheet(stored: StoredChargeSheet): ChargeSheet {
  return {
    caseId: stored.caseId,
    title: stored.title,
    source: stored.source,
    defendant: stored.defendant,
    affectedParty: stored.affectedParty,
    act: stored.act,
    question: stored.question,
    // The database constraint allows exactly JUSTIFIED and NOT JUSTIFIED.
    allowedVerdicts: stored.allowedVerdicts as readonly AllowedVerdict[],
    judgmentType: stored.judgmentType,
    agreedFacts: stored.agreedFacts,
    openQuestions: stored.openQuestions,
    noteToJudges: stored.noteToJudges,
    evidenceRules: stored.evidenceRules,
    exclusions: stored.exclusions,
  };
}

function latestAttemptsByAgent(
  attempts: readonly AgentAttemptRecord[],
  stage: AgentAttemptRecord['stage'],
): LatestAttempts {
  const latest: LatestAttempts = {};
  for (const attempt of attempts) {
    if (attempt.stage !== stage) continue;
    const current = latest[attempt.agentKey];
    if (current === undefined || attempt.attemptNumber > current.attemptNumber) {
      latest[attempt.agentKey] = attempt;
    }
  }
  return latest;
}

function metadataRecord(metadata: ModelCallMetadata): Record<string, unknown> {
  return { ...metadata };
}

type ParsedStartRunRequest =
  | { readonly ok: true; readonly version: TribunalVersion; readonly chargeSheet: unknown }
  | {
      readonly ok: false;
      readonly errors: readonly ChargeSheetValidationIssue[];
    };

/** POST /api/runs takes exactly `{ version: 1 | 2, chargeSheet: {...} }`. */
function parseStartRunRequest(input: unknown): ParsedStartRunRequest {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return {
      ok: false,
      errors: [
        {
          field: 'version',
          message: 'version is required and must be 1 or 2.',
        },
      ],
    };
  }
  const record = input as Record<string, unknown>;
  if (!isTribunalVersion(record.version)) {
    return {
      ok: false,
      errors: [
        {
          field: 'version',
          message: 'version is required and must be 1 or 2.',
        },
      ],
    };
  }
  return { ok: true, version: record.version, chargeSheet: record.chargeSheet };
}

export function createTribunalWorkflow(options: TribunalWorkflowOptions): TribunalWorkflow {
  return new TribunalWorkflow(options);
}

/**
 * Runs the Tribunal workflow in the background: advocate and judge stages,
 * retries, the one-active-run rule, the daily call limit and startup recovery.
 * Database transactions are never held open during a model call.
 */
export class TribunalWorkflow {
  private readonly database: Database;
  private readonly modelClient: ModelClient;
  private readonly versionOneModelId: string;
  private readonly dailyLimit: number;
  private readonly profiles: TribunalWorkflowOptions['profiles'];
  private readonly log: WorkflowLogger;
  private readonly databaseRetryWaitsMs: readonly number[] | undefined;
  private readonly pending = new Set<Promise<void>>();

  constructor(options: TribunalWorkflowOptions) {
    this.database = options.database;
    this.modelClient = options.modelClient;
    this.versionOneModelId = options.versionOneModelId;
    this.dailyLimit = options.dailyModelCallLimit;
    this.profiles = options.profiles;
    this.log = options.log ?? ((message) => console.error(message));
    this.databaseRetryWaitsMs = options.databaseRetryWaitsMs;
  }

  /**
   * Starts a run, returns it immediately and continues the work in the
   * background. Tests can await waitForIdle() to wait until no work remains.
   */
  async startRun(input: unknown): Promise<StartRunOutcome> {
    const request = parseStartRunRequest(input);
    if (!request.ok) {
      return { ok: false, code: 'INVALID_VERSION', errors: request.errors };
    }

    const validation = validateChargeSheet(request.chargeSheet);
    if (!validation.ok) {
      return { ok: false, code: 'INVALID_CHARGE_SHEET', errors: validation.errors };
    }

    const usage = await getTodayModelCallUsage(this.database);
    const remaining = Math.max(0, this.dailyLimit - usage.calls);
    if (remaining < MIN_MODEL_CALLS_PER_RUN) {
      return {
        ok: false,
        code: 'DAILY_LIMIT',
        message: notEnoughModelCallsMessage(remaining),
        remaining,
      };
    }

    const chargeSheet = validation.chargeSheet;
    const started = await startRunWithChargeSheet(this.database, {
      chargeSheet,
      version: request.version,
      buildAdvocateSnapshots: (chargeSheetId) =>
        this.buildAdvocateSnapshots(chargeSheet, chargeSheetId, request.version),
    });
    if (!started.ok) {
      return { ok: false, code: 'ACTIVE_RUN', message: started.message };
    }

    for (const attempt of started.attempts) {
      this.scheduleAttempt(attempt.id);
    }
    return { ok: true, run: started.run, attempts: started.attempts };
  }

  /**
   * Retries only the given failed attempt as a new attempt with the same
   * snapshot. Refusals create no attempt.
   */
  async retryAttempt(attemptId: string): Promise<RetryAttemptOutcome> {
    const result = await retryFailedAttempt(this.database, {
      attemptId,
      dailyLimit: this.dailyLimit,
    });
    if (!result.ok) {
      return { ok: false, code: result.code, message: result.message };
    }
    this.scheduleAttempt(result.attempt.id);
    return { ok: true, attempt: result.attempt };
  }

  /** Waits until every background task, including tasks they start, is done. */
  async waitForIdle(): Promise<void> {
    while (this.pending.size > 0) {
      await Promise.all([...this.pending]);
    }
  }

  /**
   * Startup recovery. It never makes a model call: it fails every leftover
   * PENDING or RUNNING attempt, and in the judge-stage gap it creates the three
   * judge attempts and marks them interrupted so the user can retry them.
   * Running it twice is safe.
   */
  async recoverInterruptedRuns(): Promise<RecoveryReport> {
    const interruptedAttempts = await failUnfinishedAttempts(this.database);
    const waitingRunIds = await listRunsAwaitingJudgeStage(this.database);
    let interruptedJudgeAttempts = 0;

    for (const runId of waitingRunIds) {
      const judgeSnapshots = await this.buildJudgeSnapshotsFromStoredOutputs(runId);
      if (judgeSnapshots === null) continue;
      const created = await createJudgeAttemptsIfReady(this.database, {
        runId,
        judgeSnapshots,
      });
      if (!created.created) continue;
      for (const attempt of created.attempts) {
        await markAttemptFailed(this.database, attempt.id, {
          failureCode: INTERRUPTED_FAILURE_CODE,
          failureSummary: INTERRUPTED_FAILURE_SUMMARY,
        });
        interruptedJudgeAttempts += 1;
      }
    }

    return { interruptedAttempts, interruptedJudgeAttempts };
  }

  private buildAdvocateSnapshots(
    chargeSheet: ChargeSheet,
    chargeSheetId: string,
    version: TribunalVersion,
  ): Record<AdvocateKey, InputSnapshot> {
    const snapshots = {} as Record<AdvocateKey, InputSnapshot>;
    for (const advocateKey of ADVOCATE_KEYS) {
      snapshots[advocateKey] = buildInputSnapshot({
        chargeSheet,
        chargeSheetId,
        profile: this.profiles.advocates[advocateKey],
        modelId: modelForParticipant(version, advocateKey, this.versionOneModelId),
      });
    }
    return snapshots;
  }

  private scheduleAttempt(attemptId: string): void {
    this.track(this.executeAttempt(attemptId));
  }

  private track(task: Promise<void>): void {
    const tracked: Promise<void> = task
      .catch(() => {
        this.log('A background workflow task failed unexpectedly.');
      })
      .finally(() => {
        this.pending.delete(tracked);
      });
    this.pending.add(tracked);
  }

  private async executeAttempt(attemptId: string): Promise<void> {
    let claim;
    try {
      claim = await claimAttemptCall(this.database, {
        attemptId,
        dailyLimit: this.dailyLimit,
      });
    } catch {
      await this.failAfterUnexpectedError(attemptId);
      this.log('Could not prepare an agent attempt for a model call.');
      return;
    }
    // A refusal (limit reached or recovery already finished it) records its own
    // state in the claim transaction. No provider call starts.
    if (!claim.claimed) return;
    const attempt = claim.attempt;

    let callResult: ModelCallResult;
    try {
      callResult = await this.modelClient.call(attempt.inputSnapshot);
    } catch {
      await this.recordUnexpectedFailure(attempt);
      return;
    }

    if (!callResult.ok) {
      await this.failAttempt(attempt, {
        failureCode: callResult.failure.code,
        failureSummary: callResult.failure.summary,
        failureDetails: callResult.failure.details,
      });
      return;
    }

    let chargeSheet: ChargeSheet;
    try {
      chargeSheet = toChargeSheet(
        (await this.retryDatabaseStep(() => this.getRunContext(attempt.runId))).chargeSheet,
      );
    } catch {
      await this.recordUnexpectedFailure(attempt);
      return;
    }

    const rawResponse = callResult.answer.text;
    const validation =
      attempt.stage === 'ADVOCATE'
        ? validateAdvocateOutput(rawResponse, chargeSheet)
        : validateJudgeOutput(rawResponse, chargeSheet);

    if (!validation.ok) {
      await this.failAttempt(attempt, {
        failureCode: INVALID_FORMAT_FAILURE_CODE,
        failureSummary: INVALID_FORMAT_FAILURE_SUMMARY,
        failureDetails: { errors: validation.errors },
        rawResponse,
        providerMetadata: metadataRecord(callResult.answer.metadata),
      });
      return;
    }

    let saved: AgentAttemptRecord | null;
    try {
      saved = await this.retryDatabaseStep(() =>
        completeRunningAttempt(this.database, attempt.id, {
          rawResponse,
          parsedOutput: validation.output as unknown as Record<string, unknown>,
          providerMetadata: metadataRecord(callResult.answer.metadata),
        }),
      );
    } catch {
      await this.recordUnexpectedFailure(attempt);
      return;
    }
    await this.continueAfterSave(attempt, saved);
  }

  private retryDatabaseStep<T>(step: () => Promise<T>): Promise<T> {
    return withDatabaseRetry(
      step,
      this.databaseRetryWaitsMs === undefined ? {} : { waitsMs: this.databaseRetryWaitsMs },
    );
  }

  /**
   * A save can succeed even though its reply is lost. If the repeated save
   * returns null, read the attempt again: COMPLETED continues to the next
   * stage, while INTERRUPTED (or any other finished state) changes nothing.
   */
  private async continueAfterSave(
    attempt: AgentAttemptRecord,
    saved: AgentAttemptRecord | null,
  ): Promise<void> {
    let finalAttempt = saved;
    if (finalAttempt === null) {
      try {
        finalAttempt = await this.retryDatabaseStep(() => getAttempt(this.database, attempt.id));
      } catch {
        this.log(`Could not read ${attempt.agentKey} after saving its result.`);
        return;
      }
    }
    if (finalAttempt?.status !== 'COMPLETED') {
      return;
    }

    try {
      if (attempt.stage === 'ADVOCATE') {
        await this.retryDatabaseStep(() => this.startJudgeStageIfReady(attempt.runId));
      } else {
        await this.retryDatabaseStep(() =>
          markRunCompletedIfJudgesCompleted(this.database, attempt.runId),
        );
      }
    } catch {
      this.log(`Could not continue the workflow after ${attempt.agentKey} completed.`);
    }
  }

  private async failAttempt(
    attempt: AgentAttemptRecord,
    input: MarkAttemptFailedInput,
  ): Promise<void> {
    let saved: AgentAttemptRecord | null;
    try {
      saved = await this.retryDatabaseStep(() =>
        failRunningAttempt(this.database, attempt.id, input),
      );
    } catch {
      this.log(`Could not record the failure for ${attempt.agentKey}.`);
      return;
    }
    await this.continueAfterSave(attempt, saved);
  }

  private async recordUnexpectedFailure(attempt: AgentAttemptRecord): Promise<void> {
    await this.failAttempt(attempt, {
      failureCode: UNEXPECTED_FAILURE_CODE,
      failureSummary: UNEXPECTED_FAILURE_SUMMARY,
    });
    this.log(`Unexpected error while running ${attempt.agentKey}; the attempt was finished when possible.`);
  }

  private async failAfterUnexpectedError(attemptId: string): Promise<void> {
    try {
      await this.retryDatabaseStep(() =>
        failUnfinishedAttempt(this.database, attemptId, {
          failureCode: UNEXPECTED_FAILURE_CODE,
          failureSummary: UNEXPECTED_FAILURE_SUMMARY,
        }),
      );
    } catch {
      // The database is unreachable; recovery will mark it interrupted later.
    }
  }

  private async getRunContext(
    runId: string,
  ): Promise<{ readonly run: RunRecord; readonly chargeSheet: StoredChargeSheet }> {
    const run = await getRun(this.database, runId);
    if (run === null) {
      throw new Error('The run no longer exists.');
    }
    const chargeSheet = await getChargeSheet(this.database, run.chargeSheetId);
    if (chargeSheet === null) {
      throw new Error('The charge sheet no longer exists.');
    }
    return { run, chargeSheet };
  }

  private async buildJudgeSnapshotsFromStoredOutputs(
    runId: string,
  ): Promise<Record<JudgeKey, InputSnapshot> | null> {
    const { run, chargeSheet: stored } = await this.getRunContext(runId);
    const chargeSheet = toChargeSheet(stored);
    const attempts = await listAttemptsForRun(this.database, runId);
    const latest = latestAttemptsByAgent(attempts, 'ADVOCATE');

    const advocateOutputs = {} as Record<AdvocateId, AdvocateOutput>;
    for (const advocateId of ADVOCATE_IDS) {
      const attempt = latest[advocateId];
      if (attempt === undefined || attempt.status !== 'COMPLETED' || attempt.parsedOutput === null) {
        return null;
      }
      const validation = validateAdvocateOutputValue(attempt.parsedOutput, chargeSheet);
      if (!validation.ok) {
        return null;
      }
      advocateOutputs[advocateId] = validation.output;
    }

    const snapshots = {} as Record<JudgeKey, InputSnapshot>;
    for (const judgeKey of JUDGE_KEYS) {
      snapshots[judgeKey] = buildInputSnapshot({
        chargeSheet,
        chargeSheetId: stored.id,
        profile: this.profiles.judges[judgeKey],
        modelId: modelForParticipant(run.version, judgeKey, this.versionOneModelId),
        advocateOutputs,
      });
    }
    return snapshots;
  }

  private async startJudgeStageIfReady(runId: string): Promise<void> {
    const attempts = await listAttemptsForRun(this.database, runId);
    if (attempts.some((attempt) => attempt.stage === 'JUDGE')) {
      // A save may have created them while losing its reply. Schedule any
      // still-PENDING judge; the claim transaction allows only one call each.
      for (const judge of attempts) {
        if (judge.stage === 'JUDGE' && judge.status === 'PENDING') {
          this.scheduleAttempt(judge.id);
        }
      }
      return;
    }
    const judgeSnapshots = await this.buildJudgeSnapshotsFromStoredOutputs(runId);
    if (judgeSnapshots === null) {
      return;
    }
    const created = await createJudgeAttemptsIfReady(this.database, {
      runId,
      judgeSnapshots,
    });
    if (!created.created) {
      return;
    }
    for (const attempt of created.attempts) {
      this.scheduleAttempt(attempt.id);
    }
  }
}
