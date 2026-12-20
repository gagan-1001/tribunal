import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createApp } from './app.js';
import { loadAllCaseFiles } from './case/loader.js';
import { TRB_JS_001_CHARGE_SHEET } from './case/trb-js-001.js';
import { EnvironmentValidationError, loadConfig, type AppConfig } from './config.js';
import { validateChargeSheet } from './validation/charge-sheet.js';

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

const entryDirectory = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(entryDirectory, '../web');

const app = await createApp({ config, webRoot });

try {
  await app.listen({ host: config.host, port: config.port });
  console.log(`Tribunal server listening on ${config.host}:${config.port}`);
} catch {
  console.error('Failed to start the server.');
  process.exit(1);
}

const shutdown = async () => {
  await app.close();
  process.exit(0);
};

process.on('SIGINT', () => {
  void shutdown();
});
process.on('SIGTERM', () => {
  void shutdown();
});
