import { afterEach, describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import { SimulatedModelClient } from './support/simulated.js';
import {
  listAttemptsForRun,
  markAttemptFailed,
} from '../server/src/storage/repositories/attempts.js';
import { saveChargeSheet } from '../server/src/storage/repositories/charge-sheets.js';
import { claimModelCall } from '../server/src/storage/repositories/model-call-usage.js';
import { startRun } from '../server/src/storage/repositories/runs.js';
import type { Database } from '../server/src/storage/database.js';
import { createTestDatabase } from './helpers/database.js';
import { makeAdvocateSnapshots } from './helpers/fixtures.js';
import {
  StagedGatedModelClient,
  advocateReply,
  allValidAgentReplies,
  makeWorkflow,
  runRequest,
} from './helpers/workflow.js';

const databases: Database[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

async function newDatabase(): Promise<Database> {
  const database = await createTestDatabase();
  databases.push(database);
  return database;
}

describe('workflow retry', () => {
  it('retries several failed agents in one run at the same time', async () => {
    const database = await newDatabase();
    const replies = allValidAgentReplies();
    replies['jon-snow'] = [
      { kind: 'malformed', text: 'jon first answer' },
      advocateReply('Defense retry: Jon acted to stop more killing.', 'jon-retry'),
    ];
    replies['grey-worm'] = [
      { kind: 'malformed', text: 'grey worm first answer' },
      advocateReply('Prosecution retry: no lawful process was followed.', 'grey-worm-retry'),
    ];
    const workflow = await makeWorkflow(database, {
      modelClient: new SimulatedModelClient([], { byAgent: replies }),
    });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await workflow.waitForIdle();

    const failed = (await listAttemptsForRun(database, started.run.id)).filter(
      (attempt) => attempt.status === 'FAILED',
    );
    expect(failed).toHaveLength(2);

    const retried = await Promise.all(failed.map((attempt) => workflow.retryAttempt(attempt.id)));
    expect(retried.every((result) => result.ok)).toBe(true);
    await workflow.waitForIdle();

    const attempts = await listAttemptsForRun(database, started.run.id);
    for (const firstAttempt of failed) {
      const history = attempts.filter((attempt) => attempt.agentKey === firstAttempt.agentKey);
      expect(history).toHaveLength(2);
      expect(history[0]!.id).toBe(firstAttempt.id);
      expect(history[0]!.status).toBe('FAILED');
      expect(history[1]!.status).toBe('COMPLETED');
      expect(history[1]!.inputSnapshot).toEqual(history[0]!.inputSnapshot);
    }
    // Exactly one judge attempt per judge, created once after the gate.
    expect(attempts.filter((attempt) => attempt.stage === 'JUDGE')).toHaveLength(3);
  });

  it('never runs a completed agent again', async () => {
    const database = await newDatabase();
    const model = new SimulatedModelClient([], { byAgent: allValidAgentReplies() });
    const workflow = await makeWorkflow(database, { modelClient: model });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await workflow.waitForIdle();
    const callsBefore = model.requests.length;

    const completed = (await listAttemptsForRun(database, started.run.id)).find(
      (attempt) => attempt.status === 'COMPLETED',
    )!;
    const result = await workflow.retryAttempt(completed.id);
    expect(result).toEqual({
      ok: false,
      code: 'ATTEMPT_NOT_FAILED',
      message: 'Only a failed attempt can be retried.',
    });
    expect(model.requests).toHaveLength(callsBefore);
    expect(
      (await listAttemptsForRun(database, started.run.id)).filter(
        (attempt) => attempt.agentKey === completed.agentKey,
      ),
    ).toHaveLength(1);
  });

  it('refuses to retry an attempt that is not the latest failed one', async () => {
    const database = await newDatabase();
    const replies = allValidAgentReplies();
    replies['grey-worm'] = [
      { kind: 'malformed', text: 'first bad answer' },
      advocateReply('Prosecution retry: now valid.', 'grey-worm-retry'),
    ];
    const workflow = await makeWorkflow(database, {
      modelClient: new SimulatedModelClient([], { byAgent: replies }),
    });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await workflow.waitForIdle();
    const firstFailed = (await listAttemptsForRun(database, started.run.id)).find(
      (attempt) => attempt.agentKey === 'grey-worm',
    )!;
    expect((await workflow.retryAttempt(firstFailed.id)).ok).toBe(true);
    await workflow.waitForIdle();
    const countBefore = (await listAttemptsForRun(database, started.run.id)).length;

    const result = await workflow.retryAttempt(firstFailed.id);
    expect(result).toEqual({
      ok: false,
      code: 'ATTEMPT_NOT_LATEST',
      message: "Only this agent's latest attempt can be retried, and only if it is FAILED.",
    });
    expect((await listAttemptsForRun(database, started.run.id)).length).toBe(countBefore);
  });

  it('refuses a retry while another run is active and creates no attempt', async () => {
    const database = await newDatabase();
    const failing = new SimulatedModelClient([], {
      byAgent: {
        'jon-snow': [{ kind: 'timeout' }],
        'tyrion-lannister': [{ kind: 'timeout' }],
        'daenerys-targaryen': [{ kind: 'timeout' }],
        'grey-worm': [{ kind: 'timeout' }],
      },
    });
    const firstWorkflow = await makeWorkflow(database, { modelClient: failing });
    const first = await firstWorkflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!first.ok) throw new Error('Expected the first run to start');
    await firstWorkflow.waitForIdle();
    const failedAttempt = (await listAttemptsForRun(database, first.run.id))[0]!;
    expect(failedAttempt.status).toBe('FAILED');

    const gated = new StagedGatedModelClient(
      new SimulatedModelClient([], { byAgent: allValidAgentReplies() }),
    );
    const secondWorkflow = await makeWorkflow(database, { modelClient: gated });
    const second = await secondWorkflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!second.ok) throw new Error('Expected the second run to start');
    await gated.waitForInFlight('ADVOCATE', 4);
    const attemptsBefore = (await listAttemptsForRun(database, first.run.id)).length;

    const retry = await firstWorkflow.retryAttempt(failedAttempt.id);
    expect(retry).toEqual({
      ok: false,
      code: 'ACTIVE_RUN',
      message: 'Another run is active. It must finish or stop before another run or retry can start.',
    });
    expect((await listAttemptsForRun(database, first.run.id)).length).toBe(attemptsBefore);

    gated.release('ADVOCATE');
    gated.release('JUDGE');
    await secondWorkflow.waitForIdle();
  });

  it('refuses a retry when the daily limit is reached and creates no attempt', async () => {
    const database = await newDatabase();
    const chargeSheet = await saveChargeSheet(database, TRB_JS_001_CHARGE_SHEET);
    const started = await startRun(database, {
      chargeSheetId: chargeSheet.id,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    if (!started.ok) throw new Error('Expected the storage run to start');
    const failed = await markAttemptFailed(database, started.attempts[0]!.id, {
      failureCode: 'TIMEOUT',
      failureSummary: 'The model did not answer within the time limit.',
    });
    for (let call = 0; call < 7; call += 1) {
      expect((await claimModelCall(database, 7)).claimed).toBe(true);
    }

    const model = new SimulatedModelClient();
    const workflow = await makeWorkflow(database, { modelClient: model, dailyLimit: 7 });
    const retry = await workflow.retryAttempt(failed.id);

    expect(retry).toEqual({
      ok: false,
      code: 'DAILY_LIMIT',
      message: 'Daily model call limit reached. Try again after 00:00 UTC.',
    });
    expect(model.requests).toHaveLength(0);
    const history = await listAttemptsForRun(database, started.run.id);
    expect(history.filter((attempt) => attempt.agentKey === failed.agentKey)).toHaveLength(1);
  });
});
