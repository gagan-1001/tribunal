export function resolveTestDatabaseUrl(env: NodeJS.ProcessEnv): string | null {
  const raw = env.TEST_DATABASE_URL?.trim();
  const inCi = env.CI === 'true' || env.GITHUB_ACTIONS === 'true';

  if (raw === undefined || raw === '') {
    if (inCi) {
      throw new Error(
        'TEST_DATABASE_URL is required in CI. It must point to a local PostgreSQL 18 test server.',
      );
    }
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('TEST_DATABASE_URL must be a valid postgres:// or postgresql:// URL.');
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('TEST_DATABASE_URL must use the postgres:// or postgresql:// protocol.');
  }

  if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    throw new Error('TEST_DATABASE_URL must point to localhost or 127.0.0.1.');
  }

  return raw;
}
