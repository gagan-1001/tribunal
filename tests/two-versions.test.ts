import { afterEach, describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import {
  VERSION_TWO_MODELS,
  assertVersionTwoModelsAreDistinct,
  modelForParticipant,
  versionTwoModelProblems,
} from '../server/src/model/participants.js';
import { listAttemptsForRun } from '../server/src/storage/repositories/attempts.js';
import type { Database } from '../server/src/storage/database.js';
import {
  AGENT_KEYS,
  type AgentAttemptRecord,
  type InputSnapshot,
} from '../server/src/storage/types.js';
import { createTestDatabase } from './helpers/database.js';
import {
  TEST_MODEL_ID,
  advocateReply,
  allValidAgentReplies,
  makeWorkflow,
  runRequest,
} from './helpers/workflow.js';
import { SimulatedModelClient } from './support/simulated.js';

const databases: Database[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

async function newDatabase(): Promise<Database> {
  const database = await createTestDatabase();
  databases.push(database);
  return database;
}

function attemptByAgent(
  attempts: readonly AgentAttemptRecord[],
  agentKey: string,
): AgentAttemptRecord {
  const attempt = attempts.find(
    (candidate) => candidate.agentKey === agentKey && candidate.status === 'COMPLETED',
  );
  if (attempt === undefined) {
    throw new Error(`Expected a completed attempt for ${agentKey}`);
  }
  return attempt;
}

/** Everything except the two fields the two versions are allowed to differ in. */
function withoutModelAndChargeSheet(snapshot: InputSnapshot): Omit<InputSnapshot, 'modelId' | 'chargeSheetId'> {
  const { modelId: _modelId, chargeSheetId: _chargeSheetId, ...rest } = snapshot;
  return rest;
}

describe('the two Tribunal versions', () => {
  it('stops startup if version 2 does not have seven different models', () => {
    expect(versionTwoModelProblems()).toEqual([]);
    const repeated = {
      ...VERSION_TWO_MODELS,
      'judge-c': VERSION_TWO_MODELS['judge-a'],
    };
    expect(versionTwoModelProblems(repeated).length).toBeGreaterThan(0);
    expect(() => assertVersionTwoModelsAreDistinct(repeated)).toThrow(
      /Version 2 must use seven different models/,
    );
    expect(() => assertVersionTwoModelsAreDistinct({ ...VERSION_TWO_MODELS, 'judge-c': '' })).toThrow(
      /Version 2 has no model for "judge-c"/,
    );
  });

  it('version 1 sends exactly one distinct model across seven calls', async () => {
    const database = await newDatabase();
    const model = new SimulatedModelClient([], { byAgent: allValidAgentReplies() });
    const workflow = await makeWorkflow(database, { modelClient: model });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET, 1));
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    await workflow.waitForIdle();

    expect(model.requests).toHaveLength(7);
    expect(new Set(model.requests.map((request) => request.modelId))).toEqual(
      new Set([TEST_MODEL_ID]),
    );
    expect(started.run.version).toBe(1);
  });

  it('version 2 sends seven different models, each to the right participant', async () => {
    const database = await newDatabase();
    const model = new SimulatedModelClient([], { byAgent: allValidAgentReplies() });
    const workflow = await makeWorkflow(database, { modelClient: model });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET, 2));
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    await workflow.waitForIdle();

    expect(model.requests).toHaveLength(7);
    expect(new Set(model.requests.map((request) => request.modelId)).size).toBe(7);
    const byAgent = Object.fromEntries(
      model.requests.map((request) => [request.profileId, request.modelId]),
    );
    expect(byAgent).toEqual({ ...VERSION_TWO_MODELS });
    expect(started.run.version).toBe(2);
  });

  it('keeps both versions identical apart from the model and the stored charge sheet', async () => {
    const database = await newDatabase();
    const firstWorkflow = await makeWorkflow(database, {
      modelClient: new SimulatedModelClient([], { byAgent: allValidAgentReplies() }),
    });

    const first = await firstWorkflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET, 1));
    if (!first.ok) throw new Error('Expected version 1 to start');
    await firstWorkflow.waitForIdle();
    const versionOneAttempts = await listAttemptsForRun(database, first.run.id);

    const secondWorkflow = await makeWorkflow(database, {
      modelClient: new SimulatedModelClient([], { byAgent: allValidAgentReplies() }),
    });
    const second = await secondWorkflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET, 2));
    if (!second.ok) throw new Error('Expected version 2 to start');
    await secondWorkflow.waitForIdle();
    const versionTwoAttempts = await listAttemptsForRun(database, second.run.id);

    expect(versionOneAttempts).toHaveLength(7);
    expect(versionTwoAttempts).toHaveLength(7);

    for (const agentKey of AGENT_KEYS) {
      const one = attemptByAgent(versionOneAttempts, agentKey);
      const two = attemptByAgent(versionTwoAttempts, agentKey);

      expect(one.inputSnapshot.chargeSheetId).not.toBe(two.inputSnapshot.chargeSheetId);
      expect(one.inputSnapshot.modelId).toBe(TEST_MODEL_ID);
      expect(two.inputSnapshot.modelId).toBe(
        modelForParticipant(2, agentKey, TEST_MODEL_ID),
      );
      expect(withoutModelAndChargeSheet(two.inputSnapshot)).toEqual(
        withoutModelAndChargeSheet(one.inputSnapshot),
      );
    }
  });

  it('keeps the version 2 model when a failed attempt is retried', async () => {
    const database = await newDatabase();
    const replies = allValidAgentReplies();
    replies['grey-worm'] = [
      { kind: 'malformed', text: 'not a json object' },
      advocateReply('Prosecution retry: every rule is answered.', 'grey-worm-v2-retry'),
    ];
    const workflow = await makeWorkflow(database, {
      modelClient: new SimulatedModelClient([], { byAgent: replies }),
    });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET, 2));
    if (!started.ok) throw new Error('Expected version 2 to start');
    await workflow.waitForIdle();

    const first = (await listAttemptsForRun(database, started.run.id)).find(
      (attempt) => attempt.agentKey === 'grey-worm' && attempt.attemptNumber === 1,
    )!;
    expect(first.status).toBe('FAILED');
    expect(first.inputSnapshot.modelId).toBe(VERSION_TWO_MODELS['grey-worm']);

    expect((await workflow.retryAttempt(first.id)).ok).toBe(true);
    await workflow.waitForIdle();

    const history = (await listAttemptsForRun(database, started.run.id))
      .filter((attempt) => attempt.agentKey === 'grey-worm')
      .sort((left, right) => left.attemptNumber - right.attemptNumber);
    expect(history).toHaveLength(2);
    expect(history[1]!.inputSnapshot).toEqual(history[0]!.inputSnapshot);
    expect(history[1]!.inputSnapshot.modelId).toBe(VERSION_TWO_MODELS['grey-worm']);
  });
});
