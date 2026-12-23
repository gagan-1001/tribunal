import { expect } from 'vitest';

export interface ExpectedDatabaseError {
  readonly code?: string;
  readonly constraint?: string;
  readonly message?: string | RegExp;
}

export async function expectDatabaseError(
  action: () => Promise<unknown>,
  expected: ExpectedDatabaseError,
): Promise<void> {
  let caught: unknown;
  try {
    await action();
  } catch (error) {
    caught = error;
  }

  expect(caught, 'Expected the database action to be rejected').toBeDefined();
  const error = caught as {
    code?: unknown;
    constraint?: unknown;
    message?: unknown;
  };
  if (expected.code !== undefined) {
    expect(error.code).toBe(expected.code);
  }
  if (expected.constraint !== undefined) {
    expect(error.constraint).toBe(expected.constraint);
  }
  if (expected.message !== undefined) {
    if (typeof expected.message === 'string') {
      expect(error.message).toBe(expected.message);
    } else {
      expect(error.message).toMatch(expected.message);
    }
  }
}
