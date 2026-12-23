import { describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import { toRunView } from '../server/src/http/views.js';
import type {
  AgentAttemptRecord,
  AgentKey,
  AttemptStatus,
  RunRecord,
  StoredChargeSheet,
} from '../server/src/storage/types.js';

const NOW = new Date('2026-12-23T12:00:00Z');

function makeRun(overrides: Partial<RunRecord> = {}): RunRecord {
  return {
    id: 'run-1',
    chargeSheetId: 'charge-sheet-1',
    version: 1,
    isActive: true,
    createdAt: NOW,
    startedAt: NOW,
    completedAt: null,
    ...overrides,
  };
}

const CHARGE_SHEET: StoredChargeSheet = {
  ...TRB_JS_001_CHARGE_SHEET,
  id: 'charge-sheet-1',
  createdAt: NOW,
};

function makeAttempt(
  agentKey: AgentKey,
  attemptNumber: number,
  status: AttemptStatus,
): AgentAttemptRecord {
  return {
    id: `${agentKey}-attempt-${attemptNumber}`,
    runId: 'run-1',
    agentKey,
    stage: agentKey.startsWith('judge-') ? 'JUDGE' : 'ADVOCATE',
    attemptNumber,
    retryOfAttemptId: attemptNumber > 1 ? `${agentKey}-attempt-${attemptNumber - 1}` : null,
    status,
    inputSnapshot: {
      modelId: 'test/model',
      profileId: agentKey,
      chargeSheetId: 'charge-sheet-1',
      messages: [],
      responseSchema: {},
      generationSettings: {},
    },
    rawResponse: null,
    parsedOutput: null,
    failureCode: status === 'FAILED' ? 'TIMEOUT' : null,
    failureSummary: status === 'FAILED' ? 'The model did not answer within the time limit.' : null,
    failureDetails: null,
    providerMetadata: null,
    createdAt: NOW,
    startedAt: NOW,
    providerCallStartedAt: NOW,
    finishedAt: status === 'PENDING' || status === 'RUNNING' ? null : NOW,
  };
}

function view(
  attempts: readonly AgentAttemptRecord[],
  options: {
    readonly run?: RunRecord;
    readonly activeRunId?: string | null;
    readonly quotaExhausted?: boolean;
  } = {},
) {
  return toRunView({
    run: options.run ?? makeRun(),
    chargeSheet: CHARGE_SHEET,
    attempts,
    activeRunId: options.activeRunId === undefined ? 'run-1' : options.activeRunId,
    quotaExhausted: options.quotaExhausted ?? false,
  });
}

function agentCanRetry(result: ReturnType<typeof view>, agentKey: AgentKey): boolean {
  const agent = result.agents.find((candidate) => candidate.id === agentKey);
  if (agent === undefined) throw new Error(`Missing agent ${agentKey}`);
  return agent.canRetry;
}

describe('run view retry hints', () => {
  it('allows another failed agent to retry while this run is active', () => {
    const result = view([
      makeAttempt('jon-snow', 1, 'FAILED'),
      makeAttempt('grey-worm', 1, 'FAILED'),
      makeAttempt('grey-worm', 2, 'RUNNING'),
    ]);

    expect(agentCanRetry(result, 'jon-snow')).toBe(true);
    expect(agentCanRetry(result, 'grey-worm')).toBe(false);
  });

  it('blocks retries while a different run is active', () => {
    const result = view([makeAttempt('jon-snow', 1, 'FAILED')], {
      run: makeRun({ isActive: false }),
      activeRunId: 'run-2',
    });

    expect(agentCanRetry(result, 'jon-snow')).toBe(false);
  });

  it('blocks retries when the daily limit is reached', () => {
    const result = view([makeAttempt('jon-snow', 1, 'FAILED')], {
      quotaExhausted: true,
    });

    expect(agentCanRetry(result, 'jon-snow')).toBe(false);
  });

  it('blocks a retry when the failed attempt is not the latest one', () => {
    const result = view([
      makeAttempt('jon-snow', 1, 'FAILED'),
      makeAttempt('jon-snow', 2, 'COMPLETED'),
    ]);

    expect(agentCanRetry(result, 'jon-snow')).toBe(false);
  });

  it('shows the requested model and the model the provider reported using', () => {
    const completed: AgentAttemptRecord = {
      ...makeAttempt('jon-snow', 1, 'COMPLETED'),
      providerMetadata: { modelUsed: 'provider/actual-model' },
    };
    const result = view([completed]);
    const agent = result.agents.find((candidate) => candidate.id === 'jon-snow')!;

    expect(agent.modelRequested).toBe('test/model');
    expect(agent.modelUsed).toBe('provider/actual-model');
    expect(agent.attempts[0]!.modelRequested).toBe('test/model');
    expect(agent.attempts[0]!.modelUsed).toBe('provider/actual-model');
  });
});
