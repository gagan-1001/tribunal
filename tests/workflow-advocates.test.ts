import { afterEach, describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import { MODEL_FAILURE_SUMMARIES, modelFailure } from '../server/src/model/types.js';
import { SimulatedModelClient } from './support/simulated.js';
import { listAttemptsForRun } from '../server/src/storage/repositories/attempts.js';
import { claimModelCall } from '../server/src/storage/repositories/model-call-usage.js';
import { getRun } from '../server/src/storage/repositories/runs.js';
import type { Database } from '../server/src/storage/database.js';
import { createTestDatabase } from './helpers/database.js';
import {
  ThrowingOnceModelClient,
  StagedGatedModelClient,
  advocateReply,
  allValidAgentReplies,
  makeWorkflow,
  runRequest,
  validAdvocateText,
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

async function tableCount(database: Database, table: string): Promise<number> {
  const result = await database.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM ${table}`,
  );
  return Number(result.rows[0]!.count);
}

describe('workflow advocate stage', () => {
  it('runs four advocates together, then three judges together, and completes the run', async () => {
    const database = await newDatabase();
    const inner = new SimulatedModelClient([], { byAgent: allValidAgentReplies() });
    const model = new StagedGatedModelClient(inner);
    const workflow = await makeWorkflow(database, { modelClient: model });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.attempts).toHaveLength(4);
    expect(new Set(started.attempts.map((attempt) => attempt.agentKey)).size).toBe(4);

    await model.waitForInFlight('ADVOCATE', 4);
    // No judge attempt exists while advocates are still running.
    expect(
      (await listAttemptsForRun(database, started.run.id)).filter(
        (attempt) => attempt.stage === 'JUDGE',
      ),
    ).toHaveLength(0);
    model.release('ADVOCATE');
    await model.waitForInFlight('JUDGE', 3);
    model.release('JUDGE');
    await workflow.waitForIdle();

    expect(model.requests).toHaveLength(7);
    expect(model.requests.slice(0, 4).map((request) => request.profileId).sort()).toEqual(
      ['daenerys-targaryen', 'grey-worm', 'jon-snow', 'tyrion-lannister'].sort(),
    );
    expect(model.requests.slice(4).map((request) => request.profileId).sort()).toEqual([
      'judge-a',
      'judge-b',
      'judge-c',
    ]);

    const attempts = await listAttemptsForRun(database, started.run.id);
    expect(attempts).toHaveLength(7);
    expect(attempts.every((attempt) => attempt.status === 'COMPLETED')).toBe(true);
    for (const request of model.requests) {
      const attempt = attempts.find(
        (candidate) => candidate.inputSnapshot.profileId === request.profileId,
      );
      expect(attempt?.inputSnapshot).toEqual(request);
    }

    const run = await getRun(database, started.run.id);
    expect(run?.isActive).toBe(false);
    expect(run?.completedAt).not.toBeNull();

    // The three verdicts stay separate; nothing is merged into a combined one.
    const verdicts = attempts
      .filter((attempt) => attempt.stage === 'JUDGE')
      .map((attempt) => attempt.parsedOutput?.verdict);
    expect(verdicts.sort()).toEqual(['JUSTIFIED', 'JUSTIFIED', 'NOT JUSTIFIED']);
  });

  it('starts no judge when one advocate fails validation', async () => {
    const database = await newDatabase();
    const replies = allValidAgentReplies();
    replies['grey-worm'] = [{ kind: 'malformed', text: 'not a json object' }];
    const workflow = await makeWorkflow(database, {
      modelClient: new SimulatedModelClient([], { byAgent: replies }),
    });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await workflow.waitForIdle();

    const attempts = await listAttemptsForRun(database, started.run.id);
    expect(attempts).toHaveLength(4);
    const failed = attempts.find((attempt) => attempt.agentKey === 'grey-worm');
    expect(failed?.status).toBe('FAILED');
    expect(failed?.failureCode).toBe('INVALID_FORMAT');
    expect(failed?.failureSummary).toBe('Failed: the answer did not follow the required format.');
    expect(failed?.rawResponse).toBe('not a json object');
    expect(failed?.parsedOutput).toBeNull();
    expect(Array.isArray(failed?.failureDetails?.errors)).toBe(true);
    expect((failed?.failureDetails?.errors as unknown[]).length).toBeGreaterThan(0);
    expect(attempts.some((attempt) => attempt.stage === 'JUDGE')).toBe(false);
    expect((await getRun(database, started.run.id))?.completedAt).toBeNull();
  });

  it('records each model failure type with its code, summary, details and no verdict', async () => {
    const database = await newDatabase();
    const workflow = await makeWorkflow(database, {
      modelClient: new SimulatedModelClient([], {
        byAgent: {
          'jon-snow': [{ kind: 'timeout' }],
          'tyrion-lannister': [
            { kind: 'failure', failure: modelFailure('RATE_LIMIT', { httpStatus: 429 }) },
          ],
          'daenerys-targaryen': [
            { kind: 'failure', failure: modelFailure('PROVIDER_ERROR', { httpStatus: 500 }) },
          ],
          'grey-worm': [
            { kind: 'failure', failure: modelFailure('INVALID_RESPONSE', { httpStatus: 200 }) },
          ],
        },
      }),
    });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await workflow.waitForIdle();

    const attempts = await listAttemptsForRun(database, started.run.id);
    expect(attempts).toHaveLength(4);
    const expected: Record<string, { code: string; details: Record<string, unknown> }> = {
      'jon-snow': { code: 'TIMEOUT', details: {} },
      'tyrion-lannister': { code: 'RATE_LIMIT', details: { httpStatus: 429 } },
      'daenerys-targaryen': { code: 'PROVIDER_ERROR', details: { httpStatus: 500 } },
      'grey-worm': { code: 'INVALID_RESPONSE', details: { httpStatus: 200 } },
    };
    for (const attempt of attempts) {
      const wanted = expected[attempt.agentKey]!;
      expect(attempt.status).toBe('FAILED');
      expect(attempt.failureCode).toBe(wanted.code);
      expect(attempt.failureSummary).toBe(
        MODEL_FAILURE_SUMMARIES[wanted.code as keyof typeof MODEL_FAILURE_SUMMARIES],
      );
      expect(attempt.failureDetails).toEqual(wanted.details);
      expect(attempt.parsedOutput).toBeNull();
      expect(attempt.rawResponse).toBeNull();
    }
    expect(attempts.some((attempt) => attempt.stage === 'JUDGE')).toBe(false);
  });

  it('marks an attempt failed and logs safely when the model client throws', async () => {
    const database = await newDatabase();
    const logs: string[] = [];
    const model = new ThrowingOnceModelClient(
      new SimulatedModelClient([], { byAgent: allValidAgentReplies() }),
      'jon-snow',
    );
    const workflow = await makeWorkflow(database, {
      modelClient: model,
      log: (message) => logs.push(message),
    });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await workflow.waitForIdle();

    const attempts = await listAttemptsForRun(database, started.run.id);
    expect(attempts).toHaveLength(4);
    const failed = attempts.find((attempt) => attempt.agentKey === 'jon-snow');
    expect(failed?.status).toBe('FAILED');
    expect(failed?.failureCode).toBe('UNEXPECTED_ERROR');
    expect(failed?.failureSummary).toBe('Failed: unexpected error');
    expect(attempts.every((attempt) => attempt.status !== 'PENDING')).toBe(true);
    expect(attempts.every((attempt) => attempt.status !== 'RUNNING')).toBe(true);

    const allLogs = logs.join('\n');
    expect(logs.length).toBeGreaterThan(0);
    expect(allLogs).not.toContain('sk-or-secret-value');
    expect(allLogs).not.toContain('unexpected test failure');
    expect(attempts.some((attempt) => attempt.stage === 'JUDGE')).toBe(false);
  });

  it('rejects an invalid charge sheet and saves nothing', async () => {
    const database = await newDatabase();
    const workflow = await makeWorkflow(database, {
      modelClient: new SimulatedModelClient([], { byAgent: allValidAgentReplies() }),
    });

    const result = await workflow.startRun(
      runRequest({ ...TRB_JS_001_CHARGE_SHEET, question: '' }),
    );
    if (result.ok || result.code !== 'INVALID_CHARGE_SHEET') {
      throw new Error('Expected an invalid charge sheet refusal');
    }
    expect(result.code).toBe('INVALID_CHARGE_SHEET');
    expect(result.errors.some((issue) => issue.field === 'question')).toBe(true);

    expect(await tableCount(database, 'charge_sheets')).toBe(0);
    expect(await tableCount(database, 'runs')).toBe(0);
    expect(await tableCount(database, 'agent_attempts')).toBe(0);
    expect(await tableCount(database, 'model_call_usage')).toBe(0);
  });

  it('refuses a second run while one is active and saves nothing for it', async () => {
    const database = await newDatabase();
    const model = new StagedGatedModelClient(
      new SimulatedModelClient([], { byAgent: allValidAgentReplies() }),
    );
    const workflow = await makeWorkflow(database, { modelClient: model });

    const first = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    expect(first.ok).toBe(true);
    await model.waitForInFlight('ADVOCATE', 4);

    const second = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    expect(second).toEqual({
      ok: false,
      code: 'ACTIVE_RUN',
      message: 'Another run is active. It must finish or stop before another run or retry can start.',
    });
    expect(await tableCount(database, 'charge_sheets')).toBe(1);
    expect(await tableCount(database, 'runs')).toBe(1);
    expect(await tableCount(database, 'agent_attempts')).toBe(4);

    model.release('ADVOCATE');
    model.release('JUDGE');
    await workflow.waitForIdle();
  });

  it('allows a run when exactly 7 calls remain', async () => {
    const database = await newDatabase();
    const workflow = await makeWorkflow(database, {
      dailyLimit: 7,
      modelClient: new SimulatedModelClient([], { byAgent: allValidAgentReplies() }),
    });

    const result = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    expect(result.ok).toBe(true);
    await workflow.waitForIdle();

    const usage = await database.query<{ calls: number }>(
      `SELECT COALESCE((SELECT calls FROM model_call_usage
        WHERE day_utc = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date), 0)::int AS calls`,
    );
    expect(usage.rows[0]!.calls).toBe(7);
  });

  it('refuses to start when only 6 calls remain and saves nothing', async () => {
    const database = await newDatabase();
    await claimModelCall(database, 7);
    const workflow = await makeWorkflow(database, {
      dailyLimit: 7,
      modelClient: new SimulatedModelClient([], { byAgent: allValidAgentReplies() }),
    });

    const result = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    expect(result).toEqual({
      ok: false,
      code: 'DAILY_LIMIT',
      message:
        'Not enough model calls remain today (UTC) to start a run: a run needs 7 and 6 remain. Try again after 00:00 UTC.',
      remaining: 6,
    });
    expect(await tableCount(database, 'charge_sheets')).toBe(0);
    expect(await tableCount(database, 'runs')).toBe(0);
    expect(await tableCount(database, 'agent_attempts')).toBe(0);
  });

  it('records a daily-limit failure when the limit is reached mid-run', async () => {
    const database = await newDatabase();
    const model = new StagedGatedModelClient(
      new SimulatedModelClient([], { byAgent: allValidAgentReplies() }),
    );
    const workflow = await makeWorkflow(database, { modelClient: model, dailyLimit: 7 });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await model.waitForInFlight('ADVOCATE', 4);
    // Consume the one call the judges will not be able to claim.
    expect((await claimModelCall(database, 7)).claimed).toBe(true);
    model.release('ADVOCATE');
    model.release('JUDGE');
    await workflow.waitForIdle();

    const attempts = await listAttemptsForRun(database, started.run.id);
    const judges = attempts.filter((attempt) => attempt.stage === 'JUDGE');
    expect(judges).toHaveLength(3);
    expect(judges.filter((attempt) => attempt.status === 'COMPLETED')).toHaveLength(2);
    const refused = judges.filter((attempt) => attempt.status === 'FAILED');
    expect(refused).toHaveLength(1);
    expect(refused[0]!.failureCode).toBe('DAILY_LIMIT');
    expect(refused[0]!.failureSummary).toBe('Daily model call limit reached');
    expect(refused[0]!.providerCallStartedAt).toBeNull();
    expect(model.requests).toHaveLength(6);
    expect((await getRun(database, started.run.id))?.completedAt).toBeNull();

    const usage = await database.query<{ calls: number }>(
      `SELECT calls FROM model_call_usage
       WHERE day_utc = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date`,
    );
    expect(usage.rows[0]!.calls).toBe(7);
  });

  it('keeps the exact snapshot of a valid retried advocate and starts judges when the set completes', async () => {
    const database = await newDatabase();
    const replies = allValidAgentReplies();
    replies['grey-worm'] = [{ kind: 'malformed', text: 'not a json object' }];
    const model = new SimulatedModelClient([], { byAgent: replies });
    const workflow = await makeWorkflow(database, { modelClient: model });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await workflow.waitForIdle();

    const failed = (await listAttemptsForRun(database, started.run.id)).find(
      (attempt) => attempt.agentKey === 'grey-worm',
    )!;
    model.enqueueFor(
      'grey-worm',
      advocateReply('Prosecution: the retry answers every rule.', 'grey-worm-retry'),
    );
    const retried = await workflow.retryAttempt(failed.id);
    expect(retried.ok).toBe(true);
    await workflow.waitForIdle();

    const attempts = await listAttemptsForRun(database, started.run.id);
    const greyWorm = attempts.filter((attempt) => attempt.agentKey === 'grey-worm');
    expect(greyWorm).toHaveLength(2);
    expect(greyWorm[0]!.id).toBe(failed.id);
    expect(greyWorm[0]!.status).toBe('FAILED');
    expect(greyWorm[0]!.rawResponse).toBe('not a json object');
    expect(greyWorm[1]!.attemptNumber).toBe(2);
    expect(greyWorm[1]!.retryOfAttemptId).toBe(failed.id);
    expect(greyWorm[1]!.inputSnapshot).toEqual(greyWorm[0]!.inputSnapshot);
    expect(greyWorm[1]!.status).toBe('COMPLETED');
    expect(attempts.filter((attempt) => attempt.stage === 'JUDGE')).toHaveLength(3);
    expect((await getRun(database, started.run.id))?.completedAt).not.toBeNull();
  });

  it('never shortens an invalid answer to make it valid', async () => {
    const database = await newDatabase();
    const tooLongClosing = [
      ...Array.from({ length: 121 }, () => 'word'),
    ].join(' ');
    const invalid = JSON.parse(validAdvocateText('Position.', 'sentinel')) as Record<
      string,
      unknown
    >;
    invalid.closing = tooLongClosing;
    const workflow = await makeWorkflow(database, {
      modelClient: new SimulatedModelClient([], {
        byAgent: {
          ...allValidAgentReplies(),
          'jon-snow': [{ kind: 'success', text: JSON.stringify(invalid) }],
        },
      }),
    });

    const started = await workflow.startRun(runRequest(TRB_JS_001_CHARGE_SHEET));
    if (!started.ok) throw new Error('Expected the run to start');
    await workflow.waitForIdle();

    const failed = (await listAttemptsForRun(database, started.run.id)).find(
      (attempt) => attempt.agentKey === 'jon-snow',
    )!;
    expect(failed.status).toBe('FAILED');
    expect(failed.failureCode).toBe('INVALID_FORMAT');
    expect(failed.rawResponse).toBe(JSON.stringify(invalid));
    expect(failed.parsedOutput).toBeNull();
    const errors = failed.failureDetails?.errors as Array<{ field: string; message: string }>;
    expect(errors.some((issue) => issue.field === 'closing')).toBe(true);
  });
});
