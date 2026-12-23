import { describe, expect, it } from 'vitest';
import { resolveTestDatabaseUrl } from './helpers/test-database-url.js';

const LOCAL_URL = 'postgresql://tribunal_test:placeholder_test_password@localhost:5432/tribunal_test';
const LOOPBACK_URL = 'postgresql://tribunal_test:placeholder_test_password@127.0.0.1:5432/tribunal_test';
const REMOTE_URL = 'postgresql://tribunal_test:placeholder_test_password@db.example.com:5432/tribunal_test';

describe('TEST_DATABASE_URL policy', () => {
  it('accepts localhost and 127.0.0.1 test URLs', () => {
    expect(resolveTestDatabaseUrl({ TEST_DATABASE_URL: LOCAL_URL })).toBe(LOCAL_URL);
    expect(resolveTestDatabaseUrl({ TEST_DATABASE_URL: LOOPBACK_URL })).toBe(LOOPBACK_URL);
  });

  it('skips locally when TEST_DATABASE_URL is unset even when DATABASE_URL exists', () => {
    expect(resolveTestDatabaseUrl({ DATABASE_URL: LOCAL_URL })).toBeNull();
  });

  it('fails in CI when TEST_DATABASE_URL is missing instead of falling back to DATABASE_URL', () => {
    expect(() => resolveTestDatabaseUrl({ CI: 'true', DATABASE_URL: LOCAL_URL })).toThrow(
      'TEST_DATABASE_URL is required in CI. It must point to a local PostgreSQL 18 test server.',
    );
    expect(() => resolveTestDatabaseUrl({ GITHUB_ACTIONS: 'true' })).toThrow(
      'TEST_DATABASE_URL is required in CI. It must point to a local PostgreSQL 18 test server.',
    );
  });

  it('refuses any host other than localhost or 127.0.0.1', () => {
    expect(() => resolveTestDatabaseUrl({ TEST_DATABASE_URL: REMOTE_URL })).toThrow(
      'TEST_DATABASE_URL must point to localhost or 127.0.0.1.',
    );
    expect(() =>
      resolveTestDatabaseUrl({ TEST_DATABASE_URL: 'postgresql://user:placeholder@[::1]:5432/db' }),
    ).toThrow('TEST_DATABASE_URL must point to localhost or 127.0.0.1.');
  });

  it('refuses invalid and non-Postgres URLs', () => {
    expect(() => resolveTestDatabaseUrl({ TEST_DATABASE_URL: 'not-a-url' })).toThrow(
      'TEST_DATABASE_URL must be a valid postgres:// or postgresql:// URL.',
    );
    expect(() =>
      resolveTestDatabaseUrl({ TEST_DATABASE_URL: 'mysql://user:placeholder@localhost:3306/db' }),
    ).toThrow('TEST_DATABASE_URL must use the postgres:// or postgresql:// protocol.');
  });
});
