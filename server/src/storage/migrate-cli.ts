import dotenv from 'dotenv';
import { EnvironmentValidationError, loadDatabaseConfig } from '../config.js';
import { runMigrations } from './migrate.js';
import { createPgDatabase, redactDatabaseSecrets } from './pg.js';

dotenv.config({ quiet: true });

let databaseUrl: string | undefined;

try {
  const config = loadDatabaseConfig(process.env);
  databaseUrl = config.databaseUrl;
  const database = createPgDatabase(config.databaseUrl);
  try {
    const result = await runMigrations(database);
    if (result.applied.length === 0) {
      console.log('Database is already up to date.');
    } else {
      console.log(`Applied migrations: ${result.applied.join(', ')}`);
    }
  } finally {
    await database.close();
  }
} catch (error) {
  if (error instanceof EnvironmentValidationError) {
    console.error(error.message);
  } else {
    const rawMessage = error instanceof Error ? error.message : 'Unknown error';
    const safeMessage =
      databaseUrl === undefined ? rawMessage : redactDatabaseSecrets(rawMessage, databaseUrl);
    console.error(`Failed to run migrations: ${safeMessage}`);
  }
  process.exitCode = 1;
}
