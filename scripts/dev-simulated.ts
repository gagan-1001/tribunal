/**
 * Development helper: the real HTTP API and web app with an in-memory PGlite
 * database and scripted answers. It never reads `.env`, never calls OpenRouter
 * or Neon, and is excluded from the production build.
 *
 * Usage: npm run dev:simulated -- --scenario judge-retry
 *    or: $env:SIMULATED_SCENARIO = 'judge-retry'; npm run dev:simulated
 */
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApp } from '../server/src/app.js';
import { loadConfig } from '../server/src/config.js';
import { modelFailure, type ModelCallResult, type ModelClient } from '../server/src/model/types.js';
import { loadProfiles } from '../server/src/profiles/index.js';
import { claimModelCall } from '../server/src/storage/repositories/model-call-usage.js';
import type { InputSnapshot } from '../server/src/storage/types.js';
import { createTribunalWorkflow } from '../server/src/workflow/index.js';
import { createTestDatabase } from '../tests/helpers/database.js';
import {
  advocateReply,
  allValidAgentReplies,
  judgeReply,
} from '../tests/helpers/workflow.js';
import { SimulatedModelClient, type SimulatedReply } from '../tests/support/simulated.js';

const SCENARIOS = [
  'all-succeed',
  'advocate-retry',
  'judge-retry',
  'all-advocates-fail',
  'daily-limit',
] as const;

type Scenario = (typeof SCENARIOS)[number];

const SCENARIO_DESCRIPTIONS: Readonly<Record<Scenario, string>> = {
  'all-succeed': 'all seven agents succeed; the three judges give differing verdicts',
  'advocate-retry': 'Jon Snow fails once, then succeeds when retried',
  'judge-retry': 'Judge B fails once, then succeeds when retried',
  'all-advocates-fail': 'all four advocates fail; no judge starts',
  'daily-limit': 'the daily call limit is already reached, so a run is refused',
};

function parseScenario(): Scenario {
  const flagIndex = process.argv.indexOf('--scenario');
  const raw =
    flagIndex === -1 ? process.env['SIMULATED_SCENARIO'] : process.argv[flagIndex + 1];
  if (raw === undefined || raw.trim() === '') {
    return 'all-succeed';
  }
  if (!(SCENARIOS as readonly string[]).includes(raw)) {
    console.error(`Unknown scenario "${raw}". Use one of: ${SCENARIOS.join(', ')}.`);
    process.exit(1);
  }
  return raw as Scenario;
}

/** Scripted replies plus a short, realistic wait so the interface shows progress. */
class DelayedModelClient implements ModelClient {
  constructor(private readonly inner: ModelClient) {}

  async call(snapshot: InputSnapshot): Promise<ModelCallResult> {
    const jitter = [...snapshot.profileId].reduce(
      (total, character) => total + character.charCodeAt(0),
      0,
    ) % 350;
    await new Promise((resolve) => {
      setTimeout(resolve, 450 + jitter);
    });
    return this.inner.call(snapshot);
  }
}

function scenarioReplies(scenario: Scenario): Record<string, SimulatedReply[]> {
  const replies = allValidAgentReplies();
  switch (scenario) {
    case 'advocate-retry':
      replies['jon-snow'] = [
        { kind: 'malformed', text: 'The answer arrived without the required JSON structure.' },
        advocateReply('Defense: Jon should be judged by what he knew.', 'jon-snow-retry'),
      ];
      break;
    case 'judge-retry':
      replies['judge-b'] = [
        { kind: 'malformed', text: 'The verdict was not in the required format.' },
        judgeReply('NOT JUSTIFIED', 'judge-b-retry'),
      ];
      break;
    case 'all-advocates-fail':
      for (const advocate of [
        'jon-snow',
        'tyrion-lannister',
        'daenerys-targaryen',
        'grey-worm',
      ]) {
        replies[advocate] = [
          {
            kind: 'failure',
            failure: modelFailure(
              'PROVIDER_ERROR',
              {},
              'The simulated provider returned an error for this scenario.',
            ),
          },
        ];
      }
      break;
    case 'all-succeed':
    case 'daily-limit':
      break;
  }
  return replies;
}

async function main(): Promise<void> {
  const scenario = parseScenario();
  const dailyLimit = scenario === 'daily-limit' ? 7 : 42;
  const port = Number(process.env['PORT']?.trim() || '3000');

  const database = await createTestDatabase();
  const profiles = await loadProfiles();
  const client = new SimulatedModelClient([], { byAgent: scenarioReplies(scenario) });
  const workflow = createTribunalWorkflow({
    database,
    modelClient: new DelayedModelClient(client),
    modelId: 'simulated/scripted-answers',
    dailyModelCallLimit: dailyLimit,
    profiles,
    log: (message) => console.error(`[workflow] ${message}`),
  });

  if (scenario === 'daily-limit') {
    for (let call = 0; call < dailyLimit; call += 1) {
      await claimModelCall(database, dailyLimit);
    }
  }

  // Built from explicit values, never from .env.
  const config = loadConfig({
    PORT: String(port),
    DATABASE_URL: 'postgres://simulated:placeholder@localhost:5432/simulated',
    OPENROUTER_API_KEY: 'sk-or-simulated-placeholder',
    OPENROUTER_MODEL: 'simulated/scripted-answers',
    DAILY_MODEL_CALL_LIMIT: String(dailyLimit),
  });

  const app = await createApp({ config, workflow, database });
  await app.listen({ host: config.host, port: config.port });

  const vite = await createViteServer({ configFile: path.resolve('vite.config.ts') });
  await vite.listen();

  console.log('');
  console.log('============================================================');
  console.log(' Tribunal SIMULATED development mode');
  console.log(' Answers are SIMULATED: no OpenRouter call is made.');
  console.log(' Database is in-memory PGlite: no Neon connection is made.');
  console.log(' .env is not read.');
  console.log(` Scenario: ${scenario} - ${SCENARIO_DESCRIPTIONS[scenario]}`);
  console.log(` API: http://localhost:${port}`);
  console.log('============================================================');
  vite.printUrls();

  let closing = false;
  const shutdown = async (): Promise<void> => {
    if (closing) return;
    closing = true;
    await vite.close();
    await app.close();
    await database.close();
    process.exit(0);
  };
  process.on('SIGINT', () => {
    void shutdown();
  });
  process.on('SIGTERM', () => {
    void shutdown();
  });
}

await main();
