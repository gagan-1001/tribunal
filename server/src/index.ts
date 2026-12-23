import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createApp } from './app.js';
import { loadAllCaseFiles } from './case/loader.js';
import { TRB_JS_001_CHARGE_SHEET } from './case/trb-js-001.js';
import { EnvironmentValidationError, loadConfig, type AppConfig } from './config.js';
import { OpenRouterClient } from './model/openrouter.js';
import { loadProfiles, type LoadedProfiles } from './profiles/index.js';
import { createPgDatabase } from './storage/pg.js';
import { validateChargeSheet } from './validation/charge-sheet.js';
import { createTribunalWorkflow } from './workflow/index.js';

dotenv.config({ quiet: true });

let config: AppConfig;
try {
  config = loadConfig(process.env);
} catch (error) {
  if (error instanceof EnvironmentValidationError) {
    console.error(error.message);
  } else {
    console.error('Failed to load environment configuration.');
  }
  process.exit(1);
}

try {
  const caseFiles = await loadAllCaseFiles();
  const defaultChargeSheet = validateChargeSheet(TRB_JS_001_CHARGE_SHEET);
  if (!defaultChargeSheet.ok) {
    throw new Error('Default charge sheet is invalid.');
  }
  console.log(
    `Loaded ${caseFiles.length} case files; ${TRB_JS_001_CHARGE_SHEET.caseId} charge sheet is valid.`,
  );
} catch {
  console.error('Failed to load case files or the default charge sheet.');
  process.exit(1);
}

let profiles: LoadedProfiles;
try {
  profiles = await loadProfiles();
} catch {
  console.error('Failed to load agent profiles.');
  process.exit(1);
}

const database = createPgDatabase(config.databaseUrl);
const modelClient = new OpenRouterClient({
  apiKey: config.openRouterApiKey,
  timeoutMs: config.modelCallTimeoutMs,
});
const workflow = createTribunalWorkflow({
  database,
  modelClient,
  versionOneModelId: config.openRouterModel,
  dailyModelCallLimit: config.dailyModelCallLimit,
  profiles,
});

// Recovery runs before the server accepts requests, so no request can see a
// half-finished run from before the restart. It never makes a model call.
try {
  const recovery = await workflow.recoverInterruptedRuns();
  console.log(
    `Startup recovery finished: ${recovery.interruptedAttempts} attempt(s) and ${recovery.interruptedJudgeAttempts} judge attempt(s) marked interrupted.`,
  );
} catch {
  console.error('Failed to connect to the database or recover interrupted runs at startup.');
  await database.close().catch(() => undefined);
  process.exit(1);
}

const entryDirectory = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(entryDirectory, '../web');

const app = await createApp({
  config,
  workflow,
  database,
  webRoot,
});

try {
  await app.listen({ host: config.host, port: config.port });
  console.log(`Tribunal server listening on ${config.host}:${config.port}`);
} catch {
  console.error('Failed to start the server.');
  await database.close().catch(() => undefined);
  process.exit(1);
}

const shutdown = async () => {
  await app.close();
  await database.close().catch(() => undefined);
  process.exit(0);
};

process.on('SIGINT', () => {
  void shutdown();
});
process.on('SIGTERM', () => {
  void shutdown();
});
