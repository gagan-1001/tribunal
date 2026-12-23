interface DatabaseErrorLike {
  readonly code?: unknown;
  readonly constraint?: unknown;
}

export function isUniqueViolation(error: unknown, constraint: string): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const candidate = error as DatabaseErrorLike;
  return candidate.code === '23505' && candidate.constraint === constraint;
}
