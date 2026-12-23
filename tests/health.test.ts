import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/src/app.js';
import { loadConfig } from '../server/src/config.js';
import type { Database } from '../server/src/storage/database.js';
import type {
  RetryAttemptOutcome,
  StartRunOutcome,
} from '../server/src/workflow/types.js';

const tempDirectories: string[] = [];

const unusedWorkflow = {
  startRun: async (): Promise<StartRunOutcome> => {
    throw new Error('not used');
  },
  retryAttempt: async (): Promise<RetryAttemptOutcome> => {
    throw new Error('not used');
  },
};

const unusedDatabase: Database = {
  query: async () => {
    throw new Error('not used');
  },
  transaction: async () => {
    throw new Error('not used');
  },
  close: async () => undefined,
};

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('GET /api/health', () => {
  it('reports that the server is running', async () => {
    const app = await createApp({
      config: loadConfig({
        DATABASE_URL: 'postgres://user:placeholder@localhost:5432/tribunal',
        OPENROUTER_API_KEY: 'sk-or-health-placeholder',
      }),
      workflow: unusedWorkflow,
      database: unusedDatabase,
    });
    try {
      const response = await app.inject({ method: 'GET', url: '/api/health' });

      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toContain('application/json');
      expect(response.json()).toEqual({ status: 'ok' });
    } finally {
      await app.close();
    }
  });

  it('does not reveal configured secrets or configuration values', async () => {
    const apiKey = 'sk-or-health-SECRET-sentinel';
    const databaseSecret = 'health-db-SECRET-sentinel';
    const config = loadConfig({
      OPENROUTER_API_KEY: apiKey,
      DATABASE_URL: `postgres://user:${databaseSecret}@example.com:5432/tribunal`,
      OPENROUTER_MODEL: 'secret/model-name-sentinel',
      DAILY_MODEL_CALL_LIMIT: '17',
      MODEL_CALL_TIMEOUT_MS: '4321',
    });
    const app = await createApp({ config, workflow: unusedWorkflow, database: unusedDatabase });
    try {
      const response = await app.inject({ method: 'GET', url: '/api/health' });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ status: 'ok' });
      for (const value of [
        apiKey,
        databaseSecret,
        'secret/model-name-sentinel',
        '17',
        '4321',
        'OPENROUTER_API_KEY',
        'DATABASE_URL',
      ]) {
        expect(response.body).not.toContain(value);
      }
    } finally {
      await app.close();
    }
  });

  it('serves the built frontend index page from the web root', async () => {
    const webRoot = await mkdtemp(path.join(os.tmpdir(), 'tribunal-web-root-'));
    tempDirectories.push(webRoot);
    await writeFile(path.join(webRoot, 'index.html'), '<!doctype html><html><body>Tribunal</body></html>');

    const app = await createApp({
      config: loadConfig({
        DATABASE_URL: 'postgres://user:placeholder@localhost:5432/tribunal',
        OPENROUTER_API_KEY: 'sk-or-health-placeholder',
      }),
      workflow: unusedWorkflow,
      database: unusedDatabase,
      webRoot,
    });
    try {
      const response = await app.inject({ method: 'GET', url: '/' });

      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toContain('text/html');
      expect(response.body).toContain('Tribunal');
    } finally {
      await app.close();
    }
  });
});
