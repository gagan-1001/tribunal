import { afterEach, describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import { SimulatedModelClient } from './support/simulated.js';
import { listAttemptsForRun } from '../server/src/storage/repositories/attempts.js';
import { getRun } from '../server/src/storage/repositories/runs.js';
import type { Database } from '../server/src/storage/database.js';
import { createTestDatabase } from './helpers/database.js';
import {
  AgentDelayedModelClient,
  FaultInjectingDatabase,
  allValidAgentReplies,
  makeWorkflow,
  runRequest,
  waitForCondition,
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

async function countAttempts(
  database: Database,
  runId: string,
  stage: 'ADVOCATE' | 'JUDGE',
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED',
): Promise<number> {
  const result = await database.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM agent_attempts
     WHERE run_id = $1 AND stage = $2 AND status = $3`,
    [runId, stage, status],
  );
  return Number(result.rows[0]!.count);
}

async function expectCanStartAnotherRun(database: Database): Promise<void> {
  const model = new SimulatedModelClient([], { byAgent: allValidAgentReplies() });
  const workflow = await makeWorkflow(database, {
    modelClient: model,
    databaseRetryWaitsMs: [1],
  });
  const result = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
  expect(result.ok).toBe(true);
  await workflow.waitForIdle();
}

describe('workflow database resilience', () => {
  it('recovers when judge creation fails once after the last advocate', async () => {
    const database = await newDatabase();
    const inner = new SimulatedModelClient([], { byAgent: allValidAgentReplies() });
    const delayed = new AgentDelayedModelClient(inner);
    const release = delayed.hold('grey-worm');
    const faulty = new FaultInjectingDatabase(database);
    const workflow = await makeWorkflow(faulty, {
      modelClient: delayed,
      databaseRetryWaitsMs: [1, 1, 1],
    });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await waitForCondition(
      async () => (await countAttempts(database, started.run.id, 'ADVOCATE', 'COMPLETED')) === 3,
      'three completed advocates',
    );
    faulty.addFault({ sqlIncludes: 'INSERT INTO agent_attempts' });
    release();
    await workflow.waitForIdle();

    expect(await countAttempts(database, started.run.id, 'JUDGE', 'COMPLETED')).toBe(3);
    expect(inner.requests).toHaveLength(7);
    const run = await getRun(database, started.run.id);
    expect(run?.isActive).toBe(false);
    expect(run?.completedAt).not.toBeNull();
    await expectCanStartAnotherRun(database);
  });

  it('recovers when the completed save fails once instead of falling into a failed save', async () => {
    const database = await newDatabase();
    const inner = new SimulatedModelClient([], { byAgent: allValidAgentReplies() });
    const delayed = new AgentDelayedModelClient(inner);
    const release = delayed.hold('grey-worm');
    const faulty = new FaultInjectingDatabase(database);
    const workflow = await makeWorkflow(faulty, {
      modelClient: delayed,
      databaseRetryWaitsMs: [1, 1],
    });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await waitForCondition(
      async () => (await countAttempts(database, started.run.id, 'ADVOCATE', 'COMPLETED')) === 3,
      'three completed advocates',
    );
    faulty.addFault({ sqlIncludes: "SET status = 'COMPLETED'" });
    faulty.addFault({ sqlIncludes: "SET status = 'FAILED'" });
    release();
    await workflow.waitForIdle();

    const attempts = await listAttemptsForRun(database, started.run.id);
    expect(attempts.find((attempt) => attempt.agentKey === 'grey-worm')?.status).toBe(
      'COMPLETED',
    );
    expect(attempts.every((attempt) => attempt.status !== 'RUNNING')).toBe(true);
    expect(attempts.every((attempt) => attempt.status !== 'PENDING')).toBe(true);
    expect(inner.requests).toHaveLength(7);
    const run = await getRun(database, started.run.id);
    expect(run?.isActive).toBe(false);
    expect(run?.completedAt).not.toBeNull();
    await expectCanStartAnotherRun(database);
  });

  it('recovers when marking the run complete fails once after the last judge', async () => {
    const database = await newDatabase();
    const inner = new SimulatedModelClient([], { byAgent: allValidAgentReplies() });
    const delayed = new AgentDelayedModelClient(inner);
    const release = delayed.hold('judge-c');
    const faulty = new FaultInjectingDatabase(database);
    const workflow = await makeWorkflow(faulty, {
      modelClient: delayed,
      databaseRetryWaitsMs: [1, 1],
    });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await waitForCondition(
      async () => (await countAttempts(database, started.run.id, 'JUDGE', 'COMPLETED')) === 2,
      'two completed judges',
    );
    faulty.addFault({ sqlIncludes: 'UPDATE runs SET completed_at' });
    release();
    await workflow.waitForIdle();

    expect(inner.requests).toHaveLength(7);
    const run = await getRun(database, started.run.id);
    expect(run?.isActive).toBe(false);
    expect(run?.completedAt).not.toBeNull();
    await expectCanStartAnotherRun(database);
  });

  it('continues the judge stage when the last advocate save loses its reply', async () => {
    const database = await newDatabase();
    const inner = new SimulatedModelClient([], { byAgent: allValidAgentReplies() });
    const delayed = new AgentDelayedModelClient(inner);
    const release = delayed.hold('grey-worm');
    const faulty = new FaultInjectingDatabase(database);
    const workflow = await makeWorkflow(faulty, {
      modelClient: delayed,
      databaseRetryWaitsMs: [1, 1],
    });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await waitForCondition(
      async () => (await countAttempts(database, started.run.id, 'ADVOCATE', 'COMPLETED')) === 3,
      'three completed advocates',
    );
    faulty.addFault({ sqlIncludes: "SET status = 'COMPLETED'", when: 'after' });
    release();
    await workflow.waitForIdle();

    expect(await countAttempts(database, started.run.id, 'ADVOCATE', 'COMPLETED')).toBe(4);
    expect(await countAttempts(database, started.run.id, 'JUDGE', 'COMPLETED')).toBe(3);
    expect(inner.requests).toHaveLength(7);
    const run = await getRun(database, started.run.id);
    expect(run?.isActive).toBe(false);
    expect(run?.completedAt).not.toBeNull();
    await expectCanStartAnotherRun(database);
  });

  it('marks the run complete when the last judge save loses its reply', async () => {
    const database = await newDatabase();
    const inner = new SimulatedModelClient([], { byAgent: allValidAgentReplies() });
    const delayed = new AgentDelayedModelClient(inner);
    const release = delayed.hold('judge-c');
    const faulty = new FaultInjectingDatabase(database);
    const workflow = await makeWorkflow(faulty, {
      modelClient: delayed,
      databaseRetryWaitsMs: [1, 1],
    });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await waitForCondition(
      async () => (await countAttempts(database, started.run.id, 'JUDGE', 'COMPLETED')) === 2,
      'two completed judges',
    );
    faulty.addFault({ sqlIncludes: "SET status = 'COMPLETED'", when: 'after' });
    release();
    await workflow.waitForIdle();

    const attempts = await listAttemptsForRun(database, started.run.id);
    expect(attempts.filter((attempt) => attempt.stage === 'JUDGE')).toHaveLength(3);
    expect(attempts.every((attempt) => attempt.status === 'COMPLETED')).toBe(true);
    expect(inner.requests).toHaveLength(7);
    const run = await getRun(database, started.run.id);
    expect(run?.isActive).toBe(false);
    expect(run?.completedAt).not.toBeNull();
    await expectCanStartAnotherRun(database);
  });

  it('recovers when reading the charge sheet fails once after a model call', async () => {
    const database = await newDatabase();
    const inner = new SimulatedModelClient([], { byAgent: allValidAgentReplies() });
    const faulty = new FaultInjectingDatabase(database);
    faulty.addFault({ sqlIncludes: 'FROM charge_sheets' });
    const workflow = await makeWorkflow(faulty, {
      modelClient: inner,
      databaseRetryWaitsMs: [1, 1],
    });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await workflow.waitForIdle();

    expect(inner.requests).toHaveLength(7);
    const run = await getRun(database, started.run.id);
    expect(run?.isActive).toBe(false);
    expect(run?.completedAt).not.toBeNull();
    await expectCanStartAnotherRun(database);
  });

  it('recovers when the failed save fails once for an invalid answer', async () => {
    const database = await newDatabase();
    const replies = allValidAgentReplies();
    replies['grey-worm'] = [{ kind: 'malformed', text: 'not a json object' }];
    const model = new SimulatedModelClient([], { byAgent: replies });
    const faulty = new FaultInjectingDatabase(database);
    faulty.addFault({ sqlIncludes: "SET status = 'FAILED'" });
    const workflow = await makeWorkflow(faulty, {
      modelClient: model,
      databaseRetryWaitsMs: [1, 1],
    });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await workflow.waitForIdle();

    const attempts = await listAttemptsForRun(database, started.run.id);
    const failed = attempts.find((attempt) => attempt.agentKey === 'grey-worm');
    expect(failed?.status).toBe('FAILED');
    expect(failed?.failureCode).toBe('INVALID_FORMAT');
    expect(attempts.every((attempt) => attempt.status !== 'RUNNING')).toBe(true);
    expect(attempts.every((attempt) => attempt.status !== 'PENDING')).toBe(true);
    expect(model.requests).toHaveLength(4);
    expect((await getRun(database, started.run.id))?.isActive).toBe(false);
    await expectCanStartAnotherRun(database);
  });
});
