export const APPROVED_OPENROUTER_MODEL = 'z-ai/glm-5.3:free';
export const DEFAULT_PORT = 3000;
export const DEFAULT_DAILY_MODEL_CALL_LIMIT = 42;
export const DEFAULT_MODEL_CALL_TIMEOUT_MS = 180_000;

export interface AppConfig {
  readonly host: '0.0.0.0';
  readonly port: number;
  readonly databaseUrl: string;
  readonly openRouterApiKey: string | undefined;
  readonly openRouterModel: string;
  readonly dailyModelCallLimit: number;
  readonly modelCallTimeoutMs: number;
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

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const problems: string[] = [];

  const rawPort = optionalValue(env, 'PORT');
  const port =
    rawPort === undefined
      ? DEFAULT_PORT
      : (parseWholeNumber(rawPort, 'PORT', 1, 65535, problems) ?? DEFAULT_PORT);

  const rawDatabaseUrl = optionalValue(env, 'DATABASE_URL');
  let databaseUrl = '';
  if (rawDatabaseUrl === undefined) {
    problems.push('DATABASE_URL is required.');
  } else {
    try {
      const parsed = new URL(rawDatabaseUrl);
      if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
        throw new Error('Unsupported database protocol');
      }
      databaseUrl = rawDatabaseUrl;
    } catch {
      problems.push('DATABASE_URL must be a valid postgres:// or postgresql:// URL.');
    }
  }

  const openRouterApiKey = optionalValue(env, 'OPENROUTER_API_KEY');

  const rawOpenRouterModel = optionalValue(env, 'OPENROUTER_MODEL');
  let openRouterModel = APPROVED_OPENROUTER_MODEL;
  if (rawOpenRouterModel !== undefined) {
    if (/^\S+$/.test(rawOpenRouterModel)) {
      openRouterModel = rawOpenRouterModel;
    } else {
      problems.push('OPENROUTER_MODEL must be a single non-empty model ID without spaces.');
    }
  }

  const dailyModelCallLimit = parsePositiveInteger(
    env,
    'DAILY_MODEL_CALL_LIMIT',
    DEFAULT_DAILY_MODEL_CALL_LIMIT,
    problems,
  );
  const modelCallTimeoutMs = parsePositiveInteger(
    env,
    'MODEL_CALL_TIMEOUT_MS',
    DEFAULT_MODEL_CALL_TIMEOUT_MS,
    problems,
  );

  if (problems.length > 0) {
    throw new EnvironmentValidationError(problems);
  }

  return {
    host: '0.0.0.0',
    port,
    databaseUrl,
    openRouterApiKey,
    openRouterModel,
    dailyModelCallLimit,
    modelCallTimeoutMs,
  };
}
