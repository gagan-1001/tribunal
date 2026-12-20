import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const SERVER_VARIABLE_NAMES = [
  'PORT',
  'DATABASE_URL',
  'OPENROUTER_API_KEY',
  'OPENROUTER_MODEL',
  'DAILY_MODEL_CALL_LIMIT',
  'MODEL_CALL_TIMEOUT_MS',
];

const SENTINEL_API_KEY = 'sk-or-bundle-test-SENTINEL-api-key-4f8c';
const SENTINEL_DATABASE_PASSWORD = 'bundle-test-SENTINEL-db-password-2b7d';
const SENTINEL_DATABASE_URL = `postgres://tribunal:${SENTINEL_DATABASE_PASSWORD}@example.invalid:5432/tribunal`;
const SENTINEL_MODEL = 'bundle-test-SENTINEL-model';

let outputDirectory = '';
let builtFiles: Array<{ relativePath: string; content: string }> = [];
const originalEnvironment: Record<string, string | undefined> = {};

async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(entryPath)));
    } else {
      files.push(entryPath);
    }
  }
  return files;
}

beforeAll(async () => {
  outputDirectory = await mkdtemp(path.join(os.tmpdir(), 'tribunal-browser-bundle-'));

  for (const name of SERVER_VARIABLE_NAMES) {
    originalEnvironment[name] = process.env[name];
  }
  process.env.OPENROUTER_API_KEY = SENTINEL_API_KEY;
  process.env.DATABASE_URL = SENTINEL_DATABASE_URL;
  process.env.OPENROUTER_MODEL = SENTINEL_MODEL;
  process.env.PORT = '45678';
  process.env.DAILY_MODEL_CALL_LIMIT = '13';
  process.env.MODEL_CALL_TIMEOUT_MS = '9876';

  try {
    await build({
      configFile: path.resolve('vite.config.ts'),
      build: {
        outDir: outputDirectory,
        emptyOutDir: true,
      },
      logLevel: 'silent',
    });
  } finally {
    for (const name of SERVER_VARIABLE_NAMES) {
      const original = originalEnvironment[name];
      if (original === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = original;
      }
    }
  }

  const files = await listFiles(outputDirectory);
  builtFiles = await Promise.all(
    files.map(async (file) => ({
      relativePath: path.relative(outputDirectory, file),
      content: await readFile(file, 'utf8'),
    })),
  );
}, 60_000);

afterAll(async () => {
  if (outputDirectory !== '') {
    await rm(outputDirectory, { recursive: true, force: true });
  }
});

describe('built browser bundle', () => {
  it('contains browser assets', () => {
    expect(builtFiles.some((file) => file.relativePath.endsWith('.html'))).toBe(true);
    expect(builtFiles.some((file) => file.relativePath.endsWith('.js'))).toBe(true);
  });

  it('does not contain any server secret values', () => {
    for (const file of builtFiles) {
      for (const secret of [
        SENTINEL_API_KEY,
        SENTINEL_DATABASE_PASSWORD,
        SENTINEL_DATABASE_URL,
        SENTINEL_MODEL,
        'SENTINEL',
      ]) {
        expect(
          file.content.includes(secret),
          `${secret} appeared in ${file.relativePath}`,
        ).toBe(false);
      }
    }
  });

  it('does not contain any server environment variable names', () => {
    for (const file of builtFiles) {
      for (const name of SERVER_VARIABLE_NAMES) {
        expect(
          file.content.includes(name),
          `${name} appeared in ${file.relativePath}`,
        ).toBe(false);
      }
    }
  });

  it('does not contain any made-up arguments or verdicts', () => {
    for (const file of builtFiles) {
      for (const text of ['JUSTIFIED', 'NOT JUSTIFIED', 'Guilty', 'Not guilty']) {
        expect(file.content).not.toContain(text);
      }
    }
  });
});
