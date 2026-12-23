import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  claimModelCall,
  getModelCallUsage,
} from '../server/src/storage/repositories/model-call-usage.js';
import { createTestDatabase } from './helpers/database.js';

const databases: Array<Awaited<ReturnType<typeof createTestDatabase>>> = [];
const tempDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
  await Promise.all(
    tempDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('daily model-call counter', () => {
  it('claims calls atomically up to the limit and persists them', async () => {
    const db = await createTestDatabase();
    databases.push(db);

    for (let expected = 1; expected <= 3; expected += 1) {
      const result = await claimModelCall(db, 3);
      expect(result.claimed).toBe(true);
      expect(result.calls).toBe(expected);
    }
    const refused = await claimModelCall(db, 3);
    expect(refused.claimed).toBe(false);
    expect(refused.calls).toBe(3);

    const usage = await getModelCallUsage(db, refused.dayUtc);
    expect(usage?.calls).toBe(3);
  });

  it('claims nothing when the limit is zero or negative through the insert path and the update path', async () => {
    const db = await createTestDatabase();
    databases.push(db);

    const zero = await claimModelCall(db, 0);
    expect(zero.claimed).toBe(false);
    expect(zero.calls).toBe(0);
    expect(await getModelCallUsage(db, zero.dayUtc)).toBeNull();

    const negative = await claimModelCall(db, -5);
    expect(negative.claimed).toBe(false);
    expect(negative.calls).toBe(0);

    await claimModelCall(db, 2);
    await claimModelCall(db, 2);
    const refusedZero = await claimModelCall(db, 0);
    expect(refusedZero.claimed).toBe(false);
    expect(refusedZero.calls).toBe(2);
    const refusedNegative = await claimModelCall(db, -1);
    expect(refusedNegative.claimed).toBe(false);
    expect(refusedNegative.calls).toBe(2);
  });

  it('uses the UTC date even when the session time zone is on another date', async () => {
    const db = await createTestDatabase();
    databases.push(db);

    const hourRow = await db.query<{ hour: number }>(
      "SELECT EXTRACT(HOUR FROM CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::int AS hour",
    );
    const utcHour = hourRow.rows[0]!.hour;
    const zone = utcHour <= 10 ? 'Pacific/Midway' : 'Pacific/Kiritimati';
    await db.query(`SET TIME ZONE '${zone}'`);

    const local = await db.query<{ day: string }>('SELECT CURRENT_DATE::text AS day');
    const utc = await db.query<{ day: string }>(
      "SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date::text AS day",
    );
    expect(local.rows[0]!.day).not.toBe(utc.rows[0]!.day);

    const result = await claimModelCall(db, 5);
    expect(result.dayUtc).toBe(utc.rows[0]!.day);
  });

  it('never exceeds the limit under parallel claim calls on PGlite', async () => {
    const db = await createTestDatabase();
    databases.push(db);

    const results = await Promise.all(
      Array.from({ length: 12 }, () => claimModelCall(db, 4)),
    );
    expect(results.filter((result) => result.claimed)).toHaveLength(4);
    const accepted = results.filter((result) => result.claimed);
    expect(accepted.map((result) => result.calls).sort((a, b) => a - b)).toEqual([1, 2, 3, 4]);
    const refused = results.filter((result) => !result.claimed);
    expect(refused.every((result) => result.calls === 4)).toBe(true);
  });

  it('keeps the daily count across a fresh connection', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tribunal-usage-'));
    tempDirectories.push(directory);
    const dataDir = path.join(directory, 'postgres-data');

    const first = await createTestDatabase({ dataDir });
    const firstClaim = await claimModelCall(first, 2);
    await claimModelCall(first, 2);
    await first.close();

    const second = await createTestDatabase({ dataDir });
    databases.push(second);
    const usage = await getModelCallUsage(second, firstClaim.dayUtc);
    expect(usage?.calls).toBe(2);
    const refused = await claimModelCall(second, 2);
    expect(refused.claimed).toBe(false);
    expect(refused.calls).toBe(2);
  });
});
