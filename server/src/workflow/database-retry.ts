/**
 * Repeats a database step after a temporary connection error, using a few
 * increasing waits that total about 20 seconds by default. It never repeats a
 * model call, and it never repeats a constraint or other permanent error.
 * Waits are configurable so tests stay fast.
 */

export const DEFAULT_DATABASE_RETRY_WAITS_MS: readonly number[] = Object.freeze([
  1_000, 2_000, 4_000, 6_000, 7_000,
]);

const CONNECTION_ERROR_CODES = new Set([
  // PostgreSQL connection exception class (08) and shutdown/capacity codes.
  '57P01',
  '57P02',
  '57P03',
  '53300',
  // Node.js network errors.
  'ECONNRESET',
  'ECONNREFUSED',
  'ECONNABORTED',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
]);

function errorCode(error: object): unknown {
  return 'code' in error ? (error as { code?: unknown }).code : undefined;
}

function errorMessage(error: object): string {
  if (!('message' in error)) {
    return '';
  }
  const message = (error as { message?: unknown }).message;
  return typeof message === 'string' ? message.toLowerCase() : '';
}

/**
 * True for errors that mean the connection failed or went away, so the same
 * statement may safely be tried again. Constraint violations and other
 * permanent errors are false.
 */
export function isTemporaryConnectionError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const code = errorCode(error);
  if (typeof code === 'string') {
    if (code.startsWith('08') || CONNECTION_ERROR_CODES.has(code)) {
      return true;
    }
  }
  const message = errorMessage(error);
  return (
    message.includes('connection terminated') ||
    message.includes('connection error') ||
    message.includes('connection timeout') ||
    message.includes('timeout exceeded when trying to connect') ||
    message.includes('server closed the connection')
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export interface DatabaseRetryOptions {
  /** Waits between tries. The number of waits is the number of repeats. */
  readonly waitsMs?: readonly number[];
  /** Injected in tests so no real time has to pass. */
  readonly sleep?: (ms: number) => Promise<void>;
}

export async function withDatabaseRetry<T>(
  step: () => Promise<T>,
  options: DatabaseRetryOptions = {},
): Promise<T> {
  const waits = options.waitsMs ?? DEFAULT_DATABASE_RETRY_WAITS_MS;
  const sleep = options.sleep ?? delay;

  for (let attempt = 0; ; attempt += 1) {
    try {
      return await step();
    } catch (error) {
      const wait = waits[attempt];
      if (wait === undefined || !isTemporaryConnectionError(error)) {
        throw error;
      }
      await sleep(wait);
    }
  }
}
