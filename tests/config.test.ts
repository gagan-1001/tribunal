import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  APPROVED_OPENROUTER_MODEL,
  DEFAULT_DAILY_MODEL_CALL_LIMIT,
  DEFAULT_MODEL_CALL_TIMEOUT_MS,
  DEFAULT_PORT,
  EnvironmentValidationError,
  loadConfig,
  loadDatabaseConfig,
  loadModelConfig,
} from '../server/src/config.js';

const FAKE_API_KEY = 'sk-or-test-SECRET-key-sentinel-7f3a';
const FAKE_DATABASE_SECRET = 'db-password-sentinel-9c1e';
const FAKE_DATABASE_URL = `postgres://user:${FAKE_DATABASE_SECRET}@localhost:5432/tribunal`;

const require = createRequire(import.meta.url);
const tsxLoader = pathToFileURL(require.resolve('tsx')).href;
const serverEntry = path.resolve('server/src/index.ts');
const tempDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

function runStartup(overrides: NodeJS.ProcessEnv): Promise<{ code: number | null; output: string }> {
  return new Promise(async (resolve, reject) => {
    const cwd = await mkdtemp(path.join(os.tmpdir(), 'tribunal-startup-'));
    tempDirectories.push(cwd);
    const environment: NodeJS.ProcessEnv = { ...process.env };
    delete environment.DATABASE_URL;
    delete environment.OPENROUTER_API_KEY;
    delete environment.OPENROUTER_MODEL;
    delete environment.PORT;
    delete environment.DAILY_MODEL_CALL_LIMIT;
    delete environment.MODEL_CALL_TIMEOUT_MS;
    Object.assign(environment, overrides);

    const child = spawn(process.execPath, ['--import', tsxLoader, serverEntry], {
      cwd,
      env: environment,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.on('error', reject);
    child.on('exit', (code) => resolve({ code, output }));
  });
}

describe('environment validation', () => {
  it('starts with defaults when optional values are not set', () => {
    expect(
      loadConfig({ DATABASE_URL: FAKE_DATABASE_URL, OPENROUTER_API_KEY: FAKE_API_KEY }),
    ).toEqual({
      host: '0.0.0.0',
      port: DEFAULT_PORT,
      databaseUrl: FAKE_DATABASE_URL,
      openRouterApiKey: FAKE_API_KEY,
      openRouterModel: APPROVED_OPENROUTER_MODEL,
      dailyModelCallLimit: DEFAULT_DAILY_MODEL_CALL_LIMIT,
      modelCallTimeoutMs: DEFAULT_MODEL_CALL_TIMEOUT_MS,
    });
  });

  it('treats empty optional values from .env.example as unset', () => {
    const config = loadConfig({
      DATABASE_URL: FAKE_DATABASE_URL,
      OPENROUTER_API_KEY: FAKE_API_KEY,
      PORT: '',
      OPENROUTER_MODEL: '',
      DAILY_MODEL_CALL_LIMIT: '',
      MODEL_CALL_TIMEOUT_MS: '',
    });

    expect(config.port).toBe(DEFAULT_PORT);
    expect(config.openRouterApiKey).toBe(FAKE_API_KEY);
    expect(config.openRouterModel).toBe(APPROVED_OPENROUTER_MODEL);
    expect(config.dailyModelCallLimit).toBe(DEFAULT_DAILY_MODEL_CALL_LIMIT);
    expect(config.modelCallTimeoutMs).toBe(DEFAULT_MODEL_CALL_TIMEOUT_MS);
  });

  it('loads only the model settings for the manual probe, without the database', () => {
    expect(loadModelConfig({ OPENROUTER_API_KEY: FAKE_API_KEY })).toEqual({
      openRouterApiKey: FAKE_API_KEY,
      openRouterModel: APPROVED_OPENROUTER_MODEL,
      modelCallTimeoutMs: DEFAULT_MODEL_CALL_TIMEOUT_MS,
    });
  });

  it('loads only the database URL for migrations, without the model key', () => {
    expect(loadDatabaseConfig({ DATABASE_URL: FAKE_DATABASE_URL })).toEqual({
      databaseUrl: FAKE_DATABASE_URL,
    });
  });

  it('requires OPENROUTER_API_KEY and never prints a value when missing', () => {
    for (const env of [{}, { OPENROUTER_API_KEY: '' }, { OPENROUTER_API_KEY: '   ' }]) {
      try {
        loadConfig({ ...env, DATABASE_URL: FAKE_DATABASE_URL });
        expect.fail('Expected missing OPENROUTER_API_KEY to be rejected');
      } catch (error) {
        expect(error).toBeInstanceOf(EnvironmentValidationError);
        expect((error as Error).message).toBe(
          'Invalid environment configuration:\n- OPENROUTER_API_KEY is required.',
        );
      }
    }
  });

  it('requires DATABASE_URL and never prints a value when missing', () => {
    for (const env of [{}, { DATABASE_URL: '' }, { DATABASE_URL: '   ' }]) {
      try {
        loadConfig({ ...env, OPENROUTER_API_KEY: FAKE_API_KEY });
        expect.fail('Expected missing DATABASE_URL to be rejected');
      } catch (error) {
        expect(error).toBeInstanceOf(EnvironmentValidationError);
        expect((error as Error).message).toBe('Invalid environment configuration:\n- DATABASE_URL is required.');
      }
    }
  });

  it('accepts valid overrides', () => {
    const config = loadConfig({
      PORT: '8080',
      OPENROUTER_API_KEY: FAKE_API_KEY,
      OPENROUTER_MODEL: 'test/model',
      DATABASE_URL: 'postgresql://user:pass@example.com:5432/tribunal',
      DAILY_MODEL_CALL_LIMIT: '7',
      MODEL_CALL_TIMEOUT_MS: '2500',
    });

    expect(config).toEqual({
      host: '0.0.0.0',
      port: 8080,
      databaseUrl: 'postgresql://user:pass@example.com:5432/tribunal',
      openRouterApiKey: FAKE_API_KEY,
      openRouterModel: 'test/model',
      dailyModelCallLimit: 7,
      modelCallTimeoutMs: 2500,
    });
  });

  it.each(['abc', '0', '65536', '-1', '3000.5', '3000abc'])(
    'rejects invalid PORT value "%s" without printing it',
    (invalidPort) => {
      try {
        loadConfig({ DATABASE_URL: FAKE_DATABASE_URL, OPENROUTER_API_KEY: FAKE_API_KEY, PORT: invalidPort });
        expect.fail('Expected invalid PORT to be rejected');
      } catch (error) {
        expect(error).toBeInstanceOf(EnvironmentValidationError);
        expect((error as Error).message).toBe(
          'Invalid environment configuration:\n- PORT must be a whole number between 1 and 65535.',
        );
      }
    },
  );

  it.each(['0', '-1', '1.5', 'abc', ''])(
    'rejects invalid DAILY_MODEL_CALL_LIMIT value "%s" without printing it',
    (invalidLimit) => {
      if (invalidLimit === '') {
        expect(
          loadConfig({
            DATABASE_URL: FAKE_DATABASE_URL,
            OPENROUTER_API_KEY: FAKE_API_KEY,
            DAILY_MODEL_CALL_LIMIT: invalidLimit,
          }).dailyModelCallLimit,
        ).toBe(DEFAULT_DAILY_MODEL_CALL_LIMIT);
        return;
      }
      try {
        loadConfig({
          DATABASE_URL: FAKE_DATABASE_URL,
          OPENROUTER_API_KEY: FAKE_API_KEY,
          DAILY_MODEL_CALL_LIMIT: invalidLimit,
        });
        expect.fail('Expected invalid DAILY_MODEL_CALL_LIMIT to be rejected');
      } catch (error) {
        expect(error).toBeInstanceOf(EnvironmentValidationError);
        expect((error as Error).message).toBe(
          'Invalid environment configuration:\n- DAILY_MODEL_CALL_LIMIT must be a whole number between 1 and 9007199254740991.',
        );
      }
    },
  );

  it.each(['0', '-100', '1.5', 'abc'])(
    'rejects invalid MODEL_CALL_TIMEOUT_MS value "%s" without printing it',
    (invalidTimeout) => {
      try {
        loadConfig({
          DATABASE_URL: FAKE_DATABASE_URL,
          OPENROUTER_API_KEY: FAKE_API_KEY,
          MODEL_CALL_TIMEOUT_MS: invalidTimeout,
        });
        expect.fail('Expected invalid MODEL_CALL_TIMEOUT_MS to be rejected');
      } catch (error) {
        expect(error).toBeInstanceOf(EnvironmentValidationError);
        expect((error as Error).message).toBe(
          'Invalid environment configuration:\n- MODEL_CALL_TIMEOUT_MS must be a whole number between 1 and 9007199254740991.',
        );
      }
    },
  );

  it('rejects a non-Postgres DATABASE_URL and never prints the secret', () => {
    const invalidUrl = `mysql://user:${FAKE_DATABASE_SECRET}@localhost:3306/tribunal`;
    try {
      loadConfig({ DATABASE_URL: invalidUrl, OPENROUTER_API_KEY: FAKE_API_KEY });
      expect.fail('Expected invalid DATABASE_URL to be rejected');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvironmentValidationError);
      const message = (error as Error).message;
      expect(message).toContain('DATABASE_URL');
      expect(message).not.toContain(FAKE_DATABASE_SECRET);
      expect(message).not.toContain(invalidUrl);
    }
  });

  it('reports every invalid value without printing any secret or raw value', () => {
    const invalidModel = 'model with spaces-SECRET-model-token';
    try {
      loadConfig({
        PORT: 'invalid-port-value',
        DAILY_MODEL_CALL_LIMIT: 'invalid-limit-value',
        MODEL_CALL_TIMEOUT_MS: 'invalid-timeout-value',
        OPENROUTER_MODEL: invalidModel,
        OPENROUTER_API_KEY: FAKE_API_KEY,
        DATABASE_URL: `not-a-url-${FAKE_DATABASE_SECRET}`,
      });
      expect.fail('Expected invalid environment to be rejected');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvironmentValidationError);
      const message = (error as Error).message;
      for (const name of [
        'PORT',
        'DATABASE_URL',
        'OPENROUTER_MODEL',
        'DAILY_MODEL_CALL_LIMIT',
        'MODEL_CALL_TIMEOUT_MS',
      ]) {
        expect(message).toContain(name);
      }
      for (const raw of [
        FAKE_API_KEY,
        FAKE_DATABASE_SECRET,
        invalidModel,
        'invalid-port-value',
        'invalid-limit-value',
        'invalid-timeout-value',
      ]) {
        expect(message).not.toContain(raw);
      }
    }
  });

  it('stops startup when DATABASE_URL is missing, naming it without a value', async () => {
    const result = await runStartup({ PORT: '4319', OPENROUTER_API_KEY: FAKE_API_KEY });

    expect(result.code).toBe(1);
    expect(result.output).toContain('Invalid environment configuration');
    expect(result.output).toContain('DATABASE_URL is required.');
    expect(result.output).not.toContain(FAKE_API_KEY);
  }, 60_000);

  it('stops startup when OPENROUTER_API_KEY is missing, naming it without a value', async () => {
    const result = await runStartup({ PORT: '4319', DATABASE_URL: FAKE_DATABASE_URL });

    expect(result.code).toBe(1);
    expect(result.output).toContain('Invalid environment configuration');
    expect(result.output).toContain('OPENROUTER_API_KEY is required.');
    expect(result.output).not.toContain(FAKE_DATABASE_SECRET);
  }, 60_000);

  it('stops startup with a clear message and no secret when a value is invalid', async () => {
    const result = await runStartup({
      PORT: 'not-a-port',
      OPENROUTER_API_KEY: FAKE_API_KEY,
      DATABASE_URL: `postgres://user:${FAKE_DATABASE_SECRET}@localhost:5432/tribunal`,
    });

    expect(result.code).toBe(1);
    expect(result.output).toContain('Invalid environment configuration');
    expect(result.output).toContain('PORT');
    expect(result.output).not.toContain(FAKE_API_KEY);
    expect(result.output).not.toContain(FAKE_DATABASE_SECRET);
    expect(result.output).not.toContain('not-a-port');
  }, 60_000);
});
