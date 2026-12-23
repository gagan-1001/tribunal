import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  ApiErrorResponse,
  CaseInfo,
  RetryAccepted,
  RunSummaryView,
  RunView,
  StartRunAccepted,
} from '../shared/api.js';
import { createApp } from '../server/src/app.js';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import { APPROVED_OPENROUTER_MODEL, loadConfig } from '../server/src/config.js';
import { VERSION_TWO_MODELS } from '../server/src/model/participants.js';
import type { ModelClient } from '../server/src/model/types.js';
import { loadProfiles } from '../server/src/profiles/index.js';
import { listAttemptsForRun } from '../server/src/storage/repositories/attempts.js';
import { claimModelCall } from '../server/src/storage/repositories/model-call-usage.js';
import type { Database, QueryResult, SqlClient } from '../server/src/storage/database.js';
import { AGENT_KEYS } from '../server/src/storage/types.js';
import { createTribunalWorkflow, type TribunalWorkflow } from '../server/src/workflow/index.js';
import { createTestDatabase } from './helpers/database.js';
import {
  AgentDelayedModelClient,
  StagedGatedModelClient,
  TEST_MODEL_ID,
  advocateReply,
  allValidAgentReplies,
} from './helpers/workflow.js';
import { SimulatedModelClient, type SimulatedReply } from './support/simulated.js';

const PUBLIC_NOTICE =
  'Do not enter personal or confidential information. Runs are public and text is sent to an external model provider.';

let database: Database;
const apps: FastifyInstance[] = [];
const workflows: TribunalWorkflow[] = [];
const tempDirectories: string[] = [];

beforeAll(async () => {
  database = await createTestDatabase();
}, 60_000);

afterAll(async () => {
  await database.close();
});

beforeEach(async () => {
  await database.query(
    'TRUNCATE charge_sheets, runs, agent_attempts, model_call_usage CASCADE',
  );
});

afterEach(async () => {
  for (const workflow of workflows.splice(0)) {
    await workflow.waitForIdle();
  }
  for (const app of apps.splice(0)) {
    await app.close();
  }
  for (const directory of tempDirectories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

interface AppOptions {
  readonly modelClient?: ModelClient;
  readonly dailyLimit?: number;
  readonly database?: Database;
  readonly log?: (message: string) => void;
  readonly webRoot?: string;
}

async function makeApp(options: AppOptions = {}): Promise<{
  app: FastifyInstance;
  workflow: TribunalWorkflow;
}> {
  const dailyLimit = options.dailyLimit ?? 42;
  const profiles = await loadProfiles();
  const workflow = createTribunalWorkflow({
    database: options.database ?? database,
    modelClient:
      options.modelClient ??
      new SimulatedModelClient([], { byAgent: allValidAgentReplies() }),
    versionOneModelId: TEST_MODEL_ID,
    dailyModelCallLimit: dailyLimit,
    profiles,
    ...(options.log === undefined ? {} : { log: options.log }),
  });
  const app = await createApp({
    config: loadConfig({
      DATABASE_URL: 'postgres://user:placeholder@localhost:5432/tribunal',
      OPENROUTER_API_KEY: 'sk-or-api-test-placeholder',
      DAILY_MODEL_CALL_LIMIT: String(dailyLimit),
    }),
    workflow,
    database: options.database ?? database,
    ...(options.log === undefined ? {} : { log: options.log }),
    ...(options.webRoot === undefined ? {} : { webRoot: options.webRoot }),
  });
  apps.push(app);
  workflows.push(workflow);
  return { app, workflow };
}

async function tableCounts(): Promise<{
  chargeSheets: number;
  runs: number;
  attempts: number;
}> {
  const result = await database.query<{
    charge_sheets: string;
    runs: string;
    agent_attempts: string;
  }>(
    `SELECT (SELECT count(*) FROM charge_sheets)::text AS charge_sheets,
            (SELECT count(*) FROM runs)::text AS runs,
            (SELECT count(*) FROM agent_attempts)::text AS agent_attempts`,
  );
  const row = result.rows[0]!;
  return {
    chargeSheets: Number(row.charge_sheets),
    runs: Number(row.runs),
    attempts: Number(row.agent_attempts),
  };
}

function collectKeys(value: unknown, keys = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectKeys(item, keys);
    }
  } else if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      keys.add(key);
      collectKeys(child, keys);
    }
  }
  return keys;
}

async function startRun(app: FastifyInstance, version: 1 | 2 = 1): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/runs',
    payload: { version, chargeSheet: TRB_JS_001_CHARGE_SHEET },
  });
  expect(response.statusCode).toBe(202);
  return (response.json() as StartRunAccepted).runId;
}

async function readRun(app: FastifyInstance, runId: string): Promise<RunView> {
  const response = await app.inject({ method: 'GET', url: `/api/runs/${runId}` });
  expect(response.statusCode).toBe(200);
  return response.json() as RunView;
}

describe('GET /api/case', () => {
  it('returns the prefilled case, limits, exact notice and fixed agent order', async () => {
    const { app } = await makeApp();
    const response = await app.inject({ method: 'GET', url: '/api/case' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const body = response.json() as CaseInfo;

    expect(body.chargeSheet).toEqual(TRB_JS_001_CHARGE_SHEET);
    expect(body.notice).toBe(PUBLIC_NOTICE);
    expect(body.limits.text).toEqual({
      caseId: 64,
      title: 200,
      source: 300,
      defendant: 150,
      affectedParty: 150,
      act: 2000,
      question: 1000,
      judgmentType: 1000,
      noteToJudges: 2000,
    });
    expect(body.limits.lists).toEqual({
      agreedFacts: { minItems: 1, maxItems: 20, maxItemLength: 1000 },
      openQuestions: { minItems: 1, maxItems: 20, maxItemLength: 1000 },
      evidenceRules: { minItems: 1, maxItems: 15, maxItemLength: 1000 },
      exclusions: { minItems: 1, maxItems: 15, maxItemLength: 1000 },
    });
    expect(body.advocates).toEqual([
      { id: 'jon-snow', name: 'Jon Snow', side: 'Defense' },
      { id: 'tyrion-lannister', name: 'Tyrion Lannister', side: 'Defense' },
      { id: 'daenerys-targaryen', name: 'Daenerys Targaryen', side: 'Prosecution' },
      { id: 'grey-worm', name: 'Grey Worm', side: 'Prosecution' },
    ]);
    expect(body.judges.map((judge) => judge.id)).toEqual([
      'judge-a',
      'judge-b',
      'judge-c',
    ]);
    expect(body.judges.map((judge) => judge.philosophicalBasis)).toEqual([
      'Kant',
      'Mill',
      'Arendt',
    ]);

    expect(body.versions.map((version) => version.version)).toEqual([1, 2]);
    const versionOne = body.versions[0]!;
    expect(versionOne.description.length).toBeGreaterThan(0);
    expect(new Set(versionOne.participants.map((participant) => participant.model))).toEqual(
      new Set([APPROVED_OPENROUTER_MODEL]),
    );
    const versionTwo = body.versions[1]!;
    expect(versionTwo.description.length).toBeGreaterThan(0);
    expect(
      Object.fromEntries(
        versionTwo.participants.map((participant) => [participant.id, participant.model]),
      ),
    ).toEqual({ ...VERSION_TWO_MODELS });
  });
});

describe('GET /api/health', () => {
  it('stays available with no-store and no cross-origin access', async () => {
    const { app } = await makeApp();
    const response = await app.inject({ method: 'GET', url: '/api/health' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('POST /api/runs', () => {
  it.each([
    { name: 'missing', payload: { chargeSheet: TRB_JS_001_CHARGE_SHEET } },
    { name: 'zero', payload: { version: 0, chargeSheet: TRB_JS_001_CHARGE_SHEET } },
    { name: 'three', payload: { version: 3, chargeSheet: TRB_JS_001_CHARGE_SHEET } },
    { name: 'text', payload: { version: '1', chargeSheet: TRB_JS_001_CHARGE_SHEET } },
  ])('rejects a $name version with 400 naming version and saves nothing', async ({ payload }) => {
    const { app } = await makeApp();

    const response = await app.inject({
      method: 'POST',
      url: '/api/runs',
      payload,
    });

    expect(response.statusCode).toBe(400);
    const body = response.json() as ApiErrorResponse;
    expect(body.error.code).toBe('INVALID_VERSION');
    expect(body.error.issues?.map((issue) => issue.field)).toEqual(['version']);
    expect(body.error.issues?.[0]?.message).toContain('version');
    expect(await tableCounts()).toEqual({ chargeSheets: 0, runs: 0, attempts: 0 });
  });

  it('accepts a valid charge sheet with 202 and exposes the stored run', async () => {
    const client = new SimulatedModelClient([], { byAgent: allValidAgentReplies() });
    const { app, workflow } = await makeApp({ modelClient: client });
    const runId = await startRun(app);
    await workflow.waitForIdle();

    const run = await readRun(app, runId);
    expect(run.version).toBe(1);
    expect(run.stage).toBe('COMPLETED');
    expect(run.active).toBe(false);
    expect(run.completedAt).not.toBeNull();
    expect(run.chargeSheet.caseId).toBe('TRB-JS-001');
    expect(run.agents.map((agent) => agent.id)).toEqual([...AGENT_KEYS]);
    expect(run.agents.every((agent) => agent.status === 'COMPLETED')).toBe(true);
    expect(run.agents.every((agent) => agent.attempts.length === 1)).toBe(true);
    expect(run.agents.every((agent) => agent.modelRequested === TEST_MODEL_ID)).toBe(true);
    expect(
      run.agents.every((agent) => agent.attempts[0]?.modelRequested === TEST_MODEL_ID),
    ).toBe(true);
    expect(client.requests).toHaveLength(7);

    // Three separate judge verdicts, each in its own result object.
    const judges = run.agents.filter((agent) => agent.stage === 'JUDGE');
    expect(judges).toHaveLength(3);
    const verdicts = judges.map((judge) => judge.attempts[0]!.result?.['verdict']);
    expect([...verdicts].sort()).toEqual(['JUSTIFIED', 'JUSTIFIED', 'NOT JUSTIFIED']);
    expect(new Set(judges.map((judge) => JSON.stringify(judge.attempts[0]!.result))).size).toBe(3);

    // Nothing combines, counts, ranks or selects a winner.
    const keys = collectKeys(run);
    for (const forbidden of [
      'majority',
      'winner',
      'ranking',
      'combinedVerdict',
      'overallVerdict',
      'finalVerdict',
      'verdictCount',
      'aggregateVerdict',
    ]) {
      expect(keys.has(forbidden), forbidden).toBe(false);
    }
    expect(run).not.toHaveProperty('verdict');

    // Reading again returns the stored state.
    const again = await app.inject({ method: 'GET', url: `/api/runs/${runId}` });
    expect(again.json()).toEqual(run);
  });

  it('starts version 2 and returns each participant model', async () => {
    const client = new SimulatedModelClient([], { byAgent: allValidAgentReplies() });
    const { app, workflow } = await makeApp({ modelClient: client });
    const runId = await startRun(app, 2);
    await workflow.waitForIdle();

    const run = await readRun(app, runId);
    expect(run.version).toBe(2);
    expect(run.agents).toHaveLength(7);
    for (const agent of run.agents) {
      expect(agent.modelRequested).toBe(VERSION_TWO_MODELS[agent.id]);
      expect(agent.attempts[0]?.modelRequested).toBe(VERSION_TWO_MODELS[agent.id]);
    }
    expect(new Set(client.requests.map((request) => request.modelId)).size).toBe(7);
  });

  it('rejects an invalid charge sheet with every faulty field and saves nothing', async () => {
    const { app } = await makeApp();
    const invalid: Record<string, unknown> = {
      ...TRB_JS_001_CHARGE_SHEET,
      title: '',
      question: 'x'.repeat(1001),
    };
    delete invalid['source'];

    const response = await app.inject({
      method: 'POST',
      url: '/api/runs',
      payload: { version: 1, chargeSheet: invalid },
    });

    expect(response.statusCode).toBe(400);
    const body = response.json() as ApiErrorResponse;
    expect(body.error.code).toBe('INVALID_CHARGE_SHEET');
    const issues = body.error.issues ?? [];
    const fields = issues.map((issue) => issue.field);
    expect(fields).toEqual(expect.arrayContaining(['title', 'question', 'source']));
    expect(issues.every((issue) => issue.message.length > 0)).toBe(true);
    expect(await tableCounts()).toEqual({ chargeSheets: 0, runs: 0, attempts: 0 });
  });

  it('refuses a second run with 409, a clear message and the active run ID', async () => {
    const inner = new SimulatedModelClient([], { byAgent: allValidAgentReplies() });
    const model = new StagedGatedModelClient(inner);
    const { app, workflow } = await makeApp({ modelClient: model });

    const firstRunId = await startRun(app);
    await model.waitForInFlight('ADVOCATE', 4);

    const inProgress = await readRun(app, firstRunId);
    expect(inProgress.active).toBe(true);
    expect(inProgress.stage).toBe('ADVOCATE');
    expect(inProgress.agents.some((agent) => agent.status === 'RUNNING')).toBe(true);

    // Version 2 shares the one-active-run rule with version 1.
    const second = await app.inject({
      method: 'POST',
      url: '/api/runs',
      payload: { version: 2, chargeSheet: TRB_JS_001_CHARGE_SHEET },
    });
    expect(second.statusCode).toBe(409);
    const body = second.json() as ApiErrorResponse;
    expect(body.error.code).toBe('ACTIVE_RUN');
    expect(body.error.runId).toBe(firstRunId);
    expect(body.error.message).toContain('Another run is active');
    expect(await tableCounts()).toEqual({ chargeSheets: 1, runs: 1, attempts: 4 });

    model.release('ADVOCATE');
    await model.waitForInFlight('JUDGE', 3);
    model.release('JUDGE');
    await workflow.waitForIdle();
  });

  it.each([1, 2] as const)(
    'refuses a version %i start with 429 when fewer than seven calls remain today',
    async (version) => {
      const { app } = await makeApp({ dailyLimit: 7 });
      await claimModelCall(database, 7);

      const response = await app.inject({
        method: 'POST',
        url: '/api/runs',
        payload: { version, chargeSheet: TRB_JS_001_CHARGE_SHEET },
      });

    expect(response.statusCode).toBe(429);
    const body = response.json() as ApiErrorResponse;
    expect(body.error.code).toBe('DAILY_LIMIT');
    expect(body.error.message).toContain('needs 7');
    expect(body.error.message).toContain('6 remain');
    expect(await tableCounts()).toEqual({ chargeSheets: 0, runs: 0, attempts: 0 });
  });
});

describe('GET /api/runs/:id', () => {
  it('returns 404 for a malformed or unknown run ID', async () => {
    const { app } = await makeApp();
    for (const url of [
      '/api/runs/not-a-uuid',
      '/api/runs/00000000-0000-4000-8000-000000000000',
    ]) {
      const response = await app.inject({ method: 'GET', url });
      expect(response.statusCode).toBe(404);
      expect(response.headers['cache-control']).toBe('no-store');
      expect((response.json() as ApiErrorResponse).error.code).toBe('NOT_FOUND');
    }
  });

  it('shows judges as not started while an advocate is failed, then retries it', async () => {
    const replies = allValidAgentReplies();
    replies['grey-worm'] = [
      { kind: 'malformed', text: 'not a json object' },
      advocateReply('Prosecution: the killing was not lawful.', 'grey-worm-retry'),
    ];
    const { app, workflow } = await makeApp({
      modelClient: new SimulatedModelClient([], { byAgent: replies }),
    });

    const runId = await startRun(app);
    await workflow.waitForIdle();
    const before = await readRun(app, runId);

    expect(before.stage).toBe('ADVOCATE');
    expect(before.active).toBe(false);
    const greyWorm = before.agents.find((agent) => agent.id === 'grey-worm')!;
    expect(greyWorm.status).toBe('FAILED');
    expect(greyWorm.canRetry).toBe(true);
    expect(greyWorm.attempts[0]!.failureCode).toBe('INVALID_FORMAT');
    expect(greyWorm.attempts[0]!.brokenRules.length).toBeGreaterThan(0);
    expect(greyWorm.attempts[0]!.result).toBeNull();
    for (const judge of before.agents.filter((agent) => agent.stage === 'JUDGE')) {
      expect(judge.status).toBe('NOT_STARTED');
      expect(judge.attempts).toEqual([]);
    }

    // The audit view keeps the exact input, raw answer and broken rules.
    const audit = await app.inject({
      method: 'GET',
      url: `/api/attempts/${greyWorm.attempts[0]!.id}`,
    });
    expect(audit.statusCode).toBe(200);
    const auditBody = audit.json() as {
      status: string;
      input: { profileId: string; messages: unknown[] };
      rawResponse: string;
      failure: { code: string; details: { errors: unknown[] } };
      result: unknown;
    };
    expect(auditBody.status).toBe('FAILED');
    expect(auditBody.input.profileId).toBe('grey-worm');
    expect(auditBody.input.messages.length).toBeGreaterThan(0);
    expect(auditBody.rawResponse).toBe('not a json object');
    expect(auditBody.failure.code).toBe('INVALID_FORMAT');
    expect(auditBody.failure.details.errors.length).toBeGreaterThan(0);
    expect(auditBody.result).toBeNull();

    const retry = await app.inject({
      method: 'POST',
      url: `/api/attempts/${greyWorm.attempts[0]!.id}/retry`,
    });
    expect(retry.statusCode).toBe(202);
    const retried = retry.json() as RetryAccepted;
    expect(retried.attempt.status).toBe('PENDING');
    expect(retried.attempt.attemptNumber).toBe(2);
    expect(retried.attempt.retryOfAttemptId).toBe(greyWorm.attempts[0]!.id);

    await workflow.waitForIdle();
    const after = await readRun(app, runId);
    expect(after.stage).toBe('COMPLETED');
    const greyWormAfter = after.agents.find((agent) => agent.id === 'grey-worm')!;
    expect(greyWormAfter.status).toBe('COMPLETED');
    expect(greyWormAfter.attempts.map((attempt) => attempt.status)).toEqual([
      'FAILED',
      'COMPLETED',
    ]);
    expect(greyWormAfter.attempts[0]!.result).toBeNull();
    expect(greyWormAfter.attempts[1]!.result).not.toBeNull();
  });
});

describe('GET /api/runs', () => {
  it('lists runs with version, title, stage, active state and times but no verdicts', async () => {
    const first = await makeApp({
      modelClient: new SimulatedModelClient([], { byAgent: allValidAgentReplies() }),
    });
    const firstRunId = await startRun(first.app);
    await first.workflow.waitForIdle();

    const second = await makeApp({
      modelClient: new SimulatedModelClient([], { byAgent: allValidAgentReplies() }),
    });
    const secondRunId = await startRun(second.app, 2);
    await second.workflow.waitForIdle();

    const response = await second.app.inject({ method: 'GET', url: '/api/runs' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const body = response.json() as { runs: RunSummaryView[] };

    expect(body.runs).toHaveLength(2);
    expect(new Set(body.runs.map((run) => run.id))).toEqual(
      new Set([firstRunId, secondRunId]),
    );
    expect(body.runs.map((run) => run.version).sort()).toEqual([1, 2]);
    for (const summary of body.runs) {
      expect(summary.stage).toBe('COMPLETED');
      expect(summary.active).toBe(false);
      expect(summary.title).toBe(TRB_JS_001_CHARGE_SHEET.title);
      expect(summary.createdAt).toBeTypeOf('string');
      expect(summary.startedAt).toBeTypeOf('string');
      expect(summary.completedAt).toBeTypeOf('string');
      expect(summary).not.toHaveProperty('verdict');
      expect(summary).not.toHaveProperty('agents');
      expect(summary).not.toHaveProperty('chargeSheet');
    }
  });
});

describe('POST /api/attempts/:id/retry', () => {
  it('rejects a completed attempt with 409 and keeps its audit view', async () => {
    const { app, workflow } = await makeApp();
    const runId = await startRun(app);
    await workflow.waitForIdle();
    const run = await readRun(app, runId);
    const completed = run.agents.find((agent) => agent.id === 'jon-snow')!.attempts[0]!;

    const audit = await app.inject({
      method: 'GET',
      url: `/api/attempts/${completed.id}`,
    });
    expect(audit.statusCode).toBe(200);
    const auditBody = audit.json() as {
      status: string;
      result: unknown;
      failure: unknown;
      rawResponse: string;
      providerMetadata: unknown;
    };
    expect(auditBody.status).toBe('COMPLETED');
    expect(auditBody.result).not.toBeNull();
    expect(auditBody.failure).toBeNull();
    expect(auditBody.rawResponse.length).toBeGreaterThan(0);
    expect(auditBody.providerMetadata).not.toBeNull();

    const retry = await app.inject({
      method: 'POST',
      url: `/api/attempts/${completed.id}/retry`,
    });
    expect(retry.statusCode).toBe(409);
    expect((retry.json() as ApiErrorResponse).error.code).toBe('ATTEMPT_NOT_FAILED');

    for (const url of [
      '/api/attempts/not-a-uuid',
      '/api/attempts/00000000-0000-4000-8000-000000000000',
    ]) {
      const response = await app.inject({ method: 'GET', url });
      expect(response.statusCode).toBe(404);
      expect((response.json() as ApiErrorResponse).error.code).toBe(
        'ATTEMPT_NOT_FOUND',
      );
    }
    const retryUnknown = await app.inject({
      method: 'POST',
      url: '/api/attempts/00000000-0000-4000-8000-000000000000/retry',
    });
    expect(retryUnknown.statusCode).toBe(404);
  });

  it('refuses a retry with 409 while another run is active', async () => {
    const replies: Record<string, SimulatedReply[]> = {};
    for (const [agent, queue] of Object.entries(allValidAgentReplies())) {
      replies[agent] = [queue[0]!, queue[0]!];
    }
    replies['grey-worm'] = [
      { kind: 'malformed', text: 'not a json object' },
      advocateReply('Prosecution: the killing was not lawful.', 'grey-worm-second'),
    ];
    const delayed = new AgentDelayedModelClient(
      new SimulatedModelClient([], { byAgent: replies }),
    );
    const { app, workflow } = await makeApp({ modelClient: delayed });

    const firstRunId = await startRun(app);
    await workflow.waitForIdle();
    const firstRun = await readRun(app, firstRunId);
    const failed = firstRun.agents.find((agent) => agent.id === 'grey-worm')!;
    expect(failed.status).toBe('FAILED');

    const release = delayed.hold('jon-snow');
    const secondRunId = await startRun(app);
    expect(secondRunId).not.toBe(firstRunId);

    const retry = await app.inject({
      method: 'POST',
      url: `/api/attempts/${failed.attempts[0]!.id}/retry`,
    });
    expect(retry.statusCode).toBe(409);
    const body = retry.json() as ApiErrorResponse;
    expect(body.error.code).toBe('ACTIVE_RUN');
    expect(body.error.message).toContain('Another run is active');

    release();
    await workflow.waitForIdle();
  });

  it('refuses a retry with 429 when the daily limit is reached', async () => {
    const replies = allValidAgentReplies();
    replies['grey-worm'] = [{ kind: 'malformed', text: 'not a json object' }];
    const { app, workflow } = await makeApp({
      modelClient: new SimulatedModelClient([], { byAgent: replies }),
      dailyLimit: 7,
    });

    const runId = await startRun(app);
    await workflow.waitForIdle();
    const run = await readRun(app, runId);
    const failed = run.agents.find((agent) => agent.id === 'grey-worm')!;
    for (let call = 4; call < 7; call += 1) {
      await claimModelCall(database, 7);
    }

    const retry = await app.inject({
      method: 'POST',
      url: `/api/attempts/${failed.attempts[0]!.id}/retry`,
    });
    expect(retry.statusCode).toBe(429);
    const body = retry.json() as ApiErrorResponse;
    expect(body.error.code).toBe('DAILY_LIMIT');
    expect(body.error.message).toContain('Daily model call limit reached');

    const attempts = await listAttemptsForRun(database, runId);
    expect(attempts.filter((attempt) => attempt.agentKey === 'grey-worm')).toHaveLength(1);
  });
});

describe('HTTP errors, static files and secrets', () => {
  it('gives clear 4xx errors for malformed JSON, wrong content type and oversized bodies', async () => {
    const { app } = await makeApp();

    const malformed = await app.inject({
      method: 'POST',
      url: '/api/runs',
      headers: { 'content-type': 'application/json' },
      payload: '{"caseId":',
    });
    expect(malformed.statusCode).toBe(400);
    expect((malformed.json() as ApiErrorResponse).error.code).toBe('INVALID_JSON');
    expect(malformed.headers['cache-control']).toBe('no-store');

    const wrongType = await app.inject({
      method: 'POST',
      url: '/api/runs',
      headers: { 'content-type': 'text/plain' },
      payload: 'hello',
    });
    expect(wrongType.statusCode).toBe(415);
    expect((wrongType.json() as ApiErrorResponse).error.code).toBe(
      'UNSUPPORTED_CONTENT_TYPE',
    );

    const oversized = await app.inject({
      method: 'POST',
      url: '/api/runs',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({
        version: 1,
        chargeSheet: { ...TRB_JS_001_CHARGE_SHEET, act: 'x'.repeat(1_100_000) },
      }),
    });
    expect(oversized.statusCode).toBe(413);
    expect((oversized.json() as ApiErrorResponse).error.code).toBe('BODY_TOO_LARGE');
  });

  it('returns JSON 404 for unknown API paths and serves the app shell for page routes', async () => {
    const webRoot = await mkdtemp(path.join(os.tmpdir(), 'tribunal-api-web-'));
    tempDirectories.push(webRoot);
    await writeFile(
      path.join(webRoot, 'index.html'),
      '<!doctype html><html><body>tribunal-shell</body></html>',
    );
    const { app } = await makeApp({ webRoot });

    const unknownApi = await app.inject({ method: 'GET', url: '/api/does-not-exist' });
    expect(unknownApi.statusCode).toBe(404);
    expect(unknownApi.headers['content-type']).toContain('application/json');
    expect((unknownApi.json() as ApiErrorResponse).error.code).toBe('NOT_FOUND');

    const page = await app.inject({ method: 'GET', url: '/runs/some-run-page' });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.body).toContain('tribunal-shell');

    const missingAsset = await app.inject({ method: 'GET', url: '/missing.js' });
    expect(missingAsset.statusCode).toBe(404);
    expect(missingAsset.headers['content-type']).toContain('text/plain');
  });

  it('returns a safe 500 and a safe log line without any key or database password', async () => {
    const fakeKey = 'sk-or-api-test-SECRET-1234567890';
    const databasePassword = 'api-test-SECRET-database-password';
    const logs: string[] = [];

    class FailingRunsDatabase implements Database {
      constructor(
        private readonly inner: Database,
        private readonly failure: Error,
      ) {}

      async query<T>(
        text: string,
        params?: readonly unknown[],
      ): Promise<QueryResult<T>> {
        if (text.includes('FROM runs')) {
          throw this.failure;
        }
        return this.inner.query<T>(text, params);
      }

      async transaction<T>(callback: (tx: SqlClient) => Promise<T>): Promise<T> {
        return this.inner.transaction(callback);
      }

      async close(): Promise<void> {
        await this.inner.close();
      }
    }

    const failing = new FailingRunsDatabase(
      database,
      new Error(
        `connection failed with ${fakeKey} and postgres://user:${databasePassword}@example.invalid/db`,
      ),
    );
    const { app } = await makeApp({ database: failing, log: (line) => logs.push(line) });

    const response = await app.inject({
      method: 'GET',
      url: '/api/runs/00000000-0000-4000-8000-000000000000',
    });

    expect(response.statusCode).toBe(500);
    const body = response.json() as ApiErrorResponse;
    expect(body.error.code).toBe('INTERNAL_ERROR');
    expect(body.error.message).toBe('Something went wrong on the server.');
    for (const secret of [fakeKey, databasePassword, 'connection failed']) {
      expect(response.body).not.toContain(secret);
    }
    const logged = logs.join('\n');
    for (const secret of [fakeKey, databasePassword, 'connection failed']) {
      expect(logged).not.toContain(secret);
    }
    expect(logged).toContain('/api/runs/:id');
  });
});
