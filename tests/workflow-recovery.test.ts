import { afterEach, describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import { SimulatedModelClient } from './support/simulated.js';
import {
  listAttemptsForRun,
  markAttemptCompleted,
  markAttemptRunning,
} from '../server/src/storage/repositories/attempts.js';
import { saveChargeSheet } from '../server/src/storage/repositories/charge-sheets.js';
import { getRun, startRun } from '../server/src/storage/repositories/runs.js';
import type { Database } from '../server/src/storage/database.js';
import { createTestDatabase } from './helpers/database.js';
import { makeAdvocateSnapshots } from './helpers/fixtures.js';
import {
  StagedGatedModelClient,
  allValidAgentReplies,
  judgeReply,
  makeWorkflow,
  runRequest,
  validAdvocateOutputValue,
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

async function makeStartedRun(database: Database) {
  const chargeSheet = await saveChargeSheet(database, TRB_JS_001_CHARGE_SHEET);
  const started = await startRun(database, {
    chargeSheetId: chargeSheet.id,
    advocateSnapshots: makeAdvocateSnapshots(),
  });
  if (!started.ok) throw new Error('Expected the storage run to start');
  return started;
}

describe('startup recovery', () => {
  it('marks pending and running attempts interrupted, leaves finished ones, and is safe to run twice', async () => {
    const database = await newDatabase();
    const started = await makeStartedRun(database);
    const [running, completed, pending, alsoRunning] = started.attempts;

    await markAttemptRunning(database, running!.id);
    await markAttemptRunning(database, completed!.id);
    await markAttemptCompleted(database, completed!.id, {
      rawResponse: '{"position":"finished"}',
      parsedOutput: validAdvocateOutputValue('Finished argument.', 'finished'),
    });
    await markAttemptRunning(database, alsoRunning!.id);

    const model = new SimulatedModelClient();
    const workflow = await makeWorkflow(database, { modelClient: model });
    const report = await workflow.recoverInterruptedRuns();

    expect(report).toEqual({ interruptedAttempts: 3, interruptedJudgeAttempts: 0 });
    let attempts = await listAttemptsForRun(database, started.run.id);
    const byId = new Map(attempts.map((attempt) => [attempt.id, attempt]));
    for (const attempt of [running!, pending!, alsoRunning!]) {
      const recovered = byId.get(attempt.id)!;
      expect(recovered.status).toBe('FAILED');
      expect(recovered.failureCode).toBe('INTERRUPTED');
      expect(recovered.failureSummary).toBe('Failed: interrupted');
      expect(recovered.parsedOutput).toBeNull();
      expect(recovered.finishedAt).not.toBeNull();
    }
    const finished = byId.get(completed!.id)!;
    expect(finished.status).toBe('COMPLETED');
    expect(finished.failureCode).toBeNull();
    expect(finished.parsedOutput).toEqual(validAdvocateOutputValue('Finished argument.', 'finished'));

    const second = await workflow.recoverInterruptedRuns();
    expect(second).toEqual({ interruptedAttempts: 0, interruptedJudgeAttempts: 0 });
    attempts = await listAttemptsForRun(database, started.run.id);
    expect(attempts).toHaveLength(4);
    expect(attempts.filter((attempt) => attempt.status === 'FAILED')).toHaveLength(3);
    expect(attempts.filter((attempt) => attempt.status === 'COMPLETED')).toHaveLength(1);
    expect(model.requests).toHaveLength(0);

    expect((await getRun(database, started.run.id))?.isActive).toBe(false);
    const next = await startRun(database, {
      chargeSheetId: started.run.chargeSheetId,
      advocateSnapshots: makeAdvocateSnapshots(),
    });
    expect(next.ok).toBe(true);
  });

  it('creates three interrupted judge attempts when all advocates completed without judges', async () => {
    const database = await newDatabase();
    const started = await makeStartedRun(database);
    for (const [index, attempt] of started.attempts.entries()) {
      await markAttemptRunning(database, attempt.id);
      await markAttemptCompleted(database, attempt.id, {
        rawResponse: JSON.stringify(validAdvocateOutputValue(`Argument ${index}.`, `advocate-${index}`)),
        parsedOutput: validAdvocateOutputValue(`Argument ${index}.`, `advocate-${index}`),
      });
    }
    expect((await getRun(database, started.run.id))?.isActive).toBe(true);

    const model = new SimulatedModelClient();
    const workflow = await makeWorkflow(database, { modelClient: model });
    const report = await workflow.recoverInterruptedRuns();

    expect(report).toEqual({ interruptedAttempts: 0, interruptedJudgeAttempts: 3 });
    expect(model.requests).toHaveLength(0);
    let attempts = await listAttemptsForRun(database, started.run.id);
    const judges = attempts.filter((attempt) => attempt.stage === 'JUDGE');
    expect(judges).toHaveLength(3);
    expect(judges.map((attempt) => attempt.agentKey).sort()).toEqual([
      'judge-a',
      'judge-b',
      'judge-c',
    ]);
    for (const judge of judges) {
      expect(judge.status).toBe('FAILED');
      expect(judge.failureCode).toBe('INTERRUPTED');
      expect(judge.failureSummary).toBe('Failed: interrupted');
      const serialized = JSON.stringify(judge.inputSnapshot);
      expect(serialized).toContain('advocate-0 point 1');
      expect(serialized).toContain('advocate-3 point 3');
    }
    expect((await getRun(database, started.run.id))?.isActive).toBe(false);

    const second = await workflow.recoverInterruptedRuns();
    expect(second).toEqual({ interruptedAttempts: 0, interruptedJudgeAttempts: 0 });
    attempts = await listAttemptsForRun(database, started.run.id);
    expect(attempts.filter((attempt) => attempt.stage === 'JUDGE')).toHaveLength(3);

    // The user can retry one interrupted judge, and it reuses its stored snapshot.
    const judge = judges[0]!;
    model.enqueueFor(judge.agentKey, judgeReply('JUSTIFIED', 'recovery-retry'));
    const retried = await workflow.retryAttempt(judge.id);
    expect(retried.ok).toBe(true);
    await workflow.waitForIdle();
    attempts = await listAttemptsForRun(database, started.run.id);
    const history = attempts
      .filter((attempt) => attempt.agentKey === judge.agentKey)
      .sort((left, right) => left.attemptNumber - right.attemptNumber);
    expect(history).toHaveLength(2);
    expect(history[1]!.status).toBe('COMPLETED');
    expect(history[1]!.inputSnapshot).toEqual(history[0]!.inputSnapshot);
  });

  it('handles a late finish after recovery quietly without changing the record', async () => {
    const database = await newDatabase();
    const model = new StagedGatedModelClient(
      new SimulatedModelClient([], { byAgent: allValidAgentReplies() }),
    );
    const workflow = await makeWorkflow(database, { modelClient: model });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await model.waitForInFlight('ADVOCATE', 4);

    const report = await workflow.recoverInterruptedRuns();
    expect(report.interruptedAttempts).toBe(4);
    model.release('ADVOCATE');
    model.release('JUDGE');
    await workflow.waitForIdle();

    const attempts = await listAttemptsForRun(database, started.run.id);
    expect(attempts).toHaveLength(4);
    for (const attempt of attempts) {
      expect(attempt.status).toBe('FAILED');
      expect(attempt.failureCode).toBe('INTERRUPTED');
      expect(attempt.failureSummary).toBe('Failed: interrupted');
      expect(attempt.rawResponse).toBeNull();
      expect(attempt.parsedOutput).toBeNull();
    }
    expect(model.requests).toHaveLength(4);
    expect((await getRun(database, started.run.id))?.isActive).toBe(false);
  });
});
