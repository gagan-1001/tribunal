import { versionTwoModelProblems } from './model/participants.js';

/**
 * The version 1 model. Version 2 uses the fixed participant table in
 * `server/src/model/participants.ts` instead.
 */
export const APPROVED_OPENROUTER_MODEL = 'z-ai/glm-5.3';
export const DEFAULT_PORT = 3000;
export const DEFAULT_DAILY_MODEL_CALL_LIMIT = 42;
export const DEFAULT_MODEL_CALL_TIMEOUT_MS = 180_000;

export interface AppConfig {
  readonly host: '0.0.0.0';
  readonly port: number;
  readonly databaseUrl: string;
  readonly openRouterApiKey: string;
  readonly openRouterModel: string;
  readonly dailyModelCallLimit: number;
  readonly modelCallTimeoutMs: number;
}

export interface ModelConfig {
  readonly openRouterApiKey: string;
  readonly openRouterModel: string;
  readonly modelCallTimeoutMs: number;
}

export interface DatabaseConfig {
  readonly databaseUrl: string;
}

export class EnvironmentValidationError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Invalid environment configuration:\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
    this.name = 'EnvironmentValidationError';
  }
}

function optionalValue(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const raw = env[name];
  if (raw === undefined) {
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed === '' ? undefined : trimmed;
}

function parseWholeNumber(
  raw: string,
  name: string,
  minimum: number,
  maximum: number,
  problems: string[],
): number | undefined {
  if (!/^[0-9]+$/.test(raw)) {
    problems.push(`${name} must be a whole number between ${minimum} and ${maximum}.`);
    return undefined;
  }

  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    problems.push(`${name} must be a whole number between ${minimum} and ${maximum}.`);
    return undefined;
  }

  return value;
}

function parsePositiveInteger(
  env: NodeJS.ProcessEnv,
  name: string,
  defaultValue: number,
  problems: string[],
): number {
  const raw = optionalValue(env, name);
  if (raw === undefined) {
    return defaultValue;
  }
  return parseWholeNumber(raw, name, 1, Number.MAX_SAFE_INTEGER, problems) ?? defaultValue;
}

function readPort(env: NodeJS.ProcessEnv, problems: string[]): number {
  const rawPort = optionalValue(env, 'PORT');
  return rawPort === undefined
    ? DEFAULT_PORT
    : (parseWholeNumber(rawPort, 'PORT', 1, 65535, problems) ?? DEFAULT_PORT);
}

function readDatabaseUrl(env: NodeJS.ProcessEnv, problems: string[]): string {
  const rawDatabaseUrl = optionalValue(env, 'DATABASE_URL');
  if (rawDatabaseUrl === undefined) {
    problems.push('DATABASE_URL is required.');
    return '';
  }
  try {
    const parsed = new URL(rawDatabaseUrl);
    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      throw new Error('Unsupported database protocol');
    }
    return rawDatabaseUrl;
  } catch {
    problems.push('DATABASE_URL must be a valid postgres:// or postgresql:// URL.');
    return '';
  }
}

function readOpenRouterApiKey(env: NodeJS.ProcessEnv, problems: string[]): string {
  const apiKey = optionalValue(env, 'OPENROUTER_API_KEY');
  if (apiKey === undefined) {
    problems.push('OPENROUTER_API_KEY is required.');
    return '';
  }
  return apiKey;
}

function readOpenRouterModel(env: NodeJS.ProcessEnv, problems: string[]): string {
  const rawOpenRouterModel = optionalValue(env, 'OPENROUTER_MODEL');
  if (rawOpenRouterModel === undefined) {
    return APPROVED_OPENROUTER_MODEL;
  }
  if (/^\S+$/.test(rawOpenRouterModel)) {
    return rawOpenRouterModel;
  }
  problems.push('OPENROUTER_MODEL must be a single non-empty model ID without spaces.');
  return APPROVED_OPENROUTER_MODEL;
}

function readModelConfig(env: NodeJS.ProcessEnv, problems: string[]): ModelConfig {
  problems.push(...versionTwoModelProblems());
  return {
    openRouterApiKey: readOpenRouterApiKey(env, problems),
    openRouterModel: readOpenRouterModel(env, problems),
    modelCallTimeoutMs: parsePositiveInteger(
      env,
      'MODEL_CALL_TIMEOUT_MS',
      DEFAULT_MODEL_CALL_TIMEOUT_MS,
      problems,
    ),
  };
}

function throwIfProblems(problems: readonly string[]): void {
  if (problems.length > 0) {
    throw new EnvironmentValidationError(problems);
  }
}

/** Model settings only, for the manual probe command. It never needs the database. */
export function loadModelConfig(env: NodeJS.ProcessEnv = process.env): ModelConfig {
  const problems: string[] = [];
  const config = readModelConfig(env, problems);
  throwIfProblems(problems);
  return config;
}

/** Database settings only, for the migration command. It never needs the model key. */
export function loadDatabaseConfig(env: NodeJS.ProcessEnv = process.env): DatabaseConfig {
  const problems: string[] = [];
  const databaseUrl = readDatabaseUrl(env, problems);
  throwIfProblems(problems);
  return { databaseUrl };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const problems: string[] = [];

  const port = readPort(env, problems);
  const databaseUrl = readDatabaseUrl(env, problems);
  const model = readModelConfig(env, problems);
  const dailyModelCallLimit = parsePositiveInteger(
    env,
    'DAILY_MODEL_CALL_LIMIT',
    DEFAULT_DAILY_MODEL_CALL_LIMIT,
    problems,
  );

  throwIfProblems(problems);

  return {
    host: '0.0.0.0',
    port,
    databaseUrl,
    ...model,
    dailyModelCallLimit,
  };
}
