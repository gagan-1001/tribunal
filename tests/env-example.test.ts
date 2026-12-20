import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const EXPECTED_VARIABLES = [
  'PORT',
  'OPENROUTER_API_KEY',
  'OPENROUTER_MODEL',
  'DATABASE_URL',
  'DAILY_MODEL_CALL_LIMIT',
  'MODEL_CALL_TIMEOUT_MS',
];

describe('.env.example', () => {
  it('lists every server variable with no values', async () => {
    const content = await readFile(path.resolve('.env.example'), 'utf8');
    const assignments = content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'))
      .map((line) => {
        const separatorIndex = line.indexOf('=');
        return {
          name: line.slice(0, separatorIndex),
          value: line.slice(separatorIndex + 1),
        };
      });

    expect(assignments.map((assignment) => assignment.name)).toEqual(EXPECTED_VARIABLES);
    for (const assignment of assignments) {
      expect(assignment.value, `${assignment.name} must be empty in .env.example`).toBe('');
    }
  });
});
