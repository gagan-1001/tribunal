import { afterEach, describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import { VERSION_TWO_MODELS } from '../server/src/model/participants.js';
import { SimulatedModelClient } from './support/simulated.js';
import { JUDGE_IDS, loadProfiles, type JudgeId } from '../server/src/profiles/index.js';
import { listAttemptsForRun } from '../server/src/storage/repositories/attempts.js';
import { getRun } from '../server/src/storage/repositories/runs.js';
import type { Database } from '../server/src/storage/database.js';
import { createTestDatabase } from './helpers/database.js';
import {
  TEST_MODEL_ID,
  advocateReply,
  allValidAgentReplies,
  judgeReply,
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

const ADVOCATE_SENTINELS: Record<string, string> = {
  'jon-snow': 'ADVOCATE-JON-SENTINEL',
  'tyrion-lannister': 'ADVOCATE-TYRION-SENTINEL',
  'daenerys-targaryen': 'ADVOCATE-DAENERYS-SENTINEL',
  'grey-worm': 'ADVOCATE-GREY-WORM-SENTINEL',
};

const JUDGE_SENTINELS: Record<string, string> = {
  'judge-a': 'JUDGE-A-OUTPUT-SENTINEL',
  'judge-b': 'JUDGE-B-OUTPUT-SENTINEL',
  'judge-c': 'JUDGE-C-OUTPUT-SENTINEL',
};

describe('workflow judge isolation', () => {
  it.each([1, 2] as const)(
    'gives each judge only the charge sheet, all advocate outputs and its own profile in version %i',
    async (version) => {
    const database = await newDatabase();
    const profiles = await loadProfiles();
    const replies = {
      'jon-snow': [advocateReply('Defense: Jon acted under extreme threat.', ADVOCATE_SENTINELS['jon-snow']!)],
      'tyrion-lannister': [
        advocateReply('Defense: the alternative was more mass killing.', ADVOCATE_SENTINELS['tyrion-lannister']!),
      ],
      'daenerys-targaryen': [
        advocateReply('Prosecution: she was unarmed and untried.', ADVOCATE_SENTINELS['daenerys-targaryen']!),
      ],
      'grey-worm': [
        advocateReply('Prosecution: no authority allowed this killing.', ADVOCATE_SENTINELS['grey-worm']!),
      ],
      'judge-a': [judgeReply('JUSTIFIED', JUDGE_SENTINELS['judge-a']!)],
      'judge-b': [
        { kind: 'malformed' as const, text: 'judge b first answer is not valid' },
        judgeReply('NOT JUSTIFIED', JUDGE_SENTINELS['judge-b']!),
      ],
      'judge-c': [judgeReply('JUSTIFIED', JUDGE_SENTINELS['judge-c']!)],
    };
    const model = new SimulatedModelClient([], { byAgent: replies });
    const workflow = await makeWorkflow(database, { modelClient: model });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET, version));
    if (!started.ok) throw new Error('Expected the run to start');
    await workflow.waitForIdle();

    let attempts = await listAttemptsForRun(database, started.run.id);
    const firstJudgeB = attempts.find(
      (attempt) => attempt.agentKey === 'judge-b' && attempt.attemptNumber === 1,
    )!;
    expect(firstJudgeB.status).toBe('FAILED');
    expect(firstJudgeB.failureCode).toBe('INVALID_FORMAT');

    const retried = await workflow.retryAttempt(firstJudgeB.id);
    expect(retried.ok).toBe(true);
    await workflow.waitForIdle();

    const judgeRequests = model.requests.filter((request) =>
      request.profileId.startsWith('judge-'),
    );
    expect(judgeRequests).toHaveLength(4);

    for (const request of judgeRequests) {
      const serialized = JSON.stringify(request);
      for (const sentinel of Object.values(ADVOCATE_SENTINELS)) {
        expect(serialized).toContain(sentinel);
      }
      for (const sentinel of Object.values(JUDGE_SENTINELS)) {
        expect(serialized).not.toContain(sentinel);
      }
      expect(request.profileId.startsWith('judge-')).toBe(true);
      expect(request.modelId).toBe(
        version === 1
          ? TEST_MODEL_ID
          : VERSION_TWO_MODELS[request.profileId as keyof typeof VERSION_TWO_MODELS],
      );
      const ownProfile = profiles.judges[request.profileId as JudgeId];
      expect(request.messages[0]!.content).toContain(ownProfile.content);
      for (const otherId of JUDGE_IDS) {
        if (otherId === request.profileId) continue;
        expect(request.messages[0]!.content).not.toContain(profiles.judges[otherId].content);
      }
    }

    attempts = await listAttemptsForRun(database, started.run.id);
    const judgeAttempts = attempts.filter((attempt) => attempt.stage === 'JUDGE');
    expect(judgeAttempts).toHaveLength(4);
    for (const attempt of judgeAttempts) {
      const serialized = JSON.stringify(attempt.inputSnapshot);
      for (const sentinel of Object.values(JUDGE_SENTINELS)) {
        expect(serialized).not.toContain(sentinel);
      }
    }
    const judgeBHistory = judgeAttempts
      .filter((attempt) => attempt.agentKey === 'judge-b')
      .sort((left, right) => left.attemptNumber - right.attemptNumber);
    expect(judgeBHistory).toHaveLength(2);
    expect(judgeBHistory[1]!.inputSnapshot).toEqual(judgeBHistory[0]!.inputSnapshot);

    // Every advocate call happened before any judge call.
    expect(
      model.requests.slice(0, 4).every((request) => !request.profileId.startsWith('judge-')),
    ).toBe(true);
    expect(
      model.requests.slice(4).every((request) => request.profileId.startsWith('judge-')),
    ).toBe(true);

    const run = await getRun(database, started.run.id);
    expect(run?.completedAt).not.toBeNull();
    },
  );

  it('leaves completed_at null until all three judges have a completed attempt', async () => {
    const database = await newDatabase();
    const replies = allValidAgentReplies();
    replies['judge-b'] = [{ kind: 'malformed', text: 'bad judge answer' }];
    const model = new SimulatedModelClient([], { byAgent: replies });
    const workflow = await makeWorkflow(database, { modelClient: model });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await workflow.waitForIdle();

    let attempts = await listAttemptsForRun(database, started.run.id);
    const judges = attempts.filter((attempt) => attempt.stage === 'JUDGE');
    expect(judges).toHaveLength(3);
    expect(judges.filter((attempt) => attempt.status === 'COMPLETED')).toHaveLength(2);
    expect(judges.filter((attempt) => attempt.status === 'FAILED')).toHaveLength(1);
    expect((await getRun(database, started.run.id))?.completedAt).toBeNull();

    const failedJudge = judges.find((attempt) => attempt.status === 'FAILED')!;
    model.enqueueFor(
      failedJudge.agentKey,
      judgeReply('JUSTIFIED', 'retried-judge-sentinel'),
    );
    expect((await workflow.retryAttempt(failedJudge.id)).ok).toBe(true);
    await workflow.waitForIdle();

    attempts = await listAttemptsForRun(database, started.run.id);
    expect(
      attempts.filter(
        (attempt) =>
          attempt.stage === 'JUDGE' &&
          attempt.status === 'COMPLETED' &&
          attempt.agentKey !== failedJudge.agentKey,
      ),
    ).toHaveLength(2);
    expect((await getRun(database, started.run.id))?.completedAt).not.toBeNull();
  });
});
