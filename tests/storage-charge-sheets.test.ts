import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import { getChargeSheet, saveChargeSheet } from '../server/src/storage/repositories/charge-sheets.js';
import { createTestDatabase } from './helpers/database.js';
import { expectDatabaseError } from './helpers/expect-error.js';

const tempDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('charge sheet storage', () => {
  it('saves a valid charge sheet and preserves every field exactly', async () => {
    const db = await createTestDatabase();
    try {
      const saved = await saveChargeSheet(db, TRB_JS_001_CHARGE_SHEET);

      expect(saved.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      );
      expect(saved.createdAt).toBeInstanceOf(Date);
      expect({
        caseId: saved.caseId,
        title: saved.title,
        source: saved.source,
        defendant: saved.defendant,
        affectedParty: saved.affectedParty,
        act: saved.act,
        question: saved.question,
        allowedVerdicts: saved.allowedVerdicts,
        judgmentType: saved.judgmentType,
        agreedFacts: saved.agreedFacts,
        openQuestions: saved.openQuestions,
        noteToJudges: saved.noteToJudges,
        evidenceRules: saved.evidenceRules,
        exclusions: saved.exclusions,
      }).toEqual(TRB_JS_001_CHARGE_SHEET);

      const reloaded = await getChargeSheet(db, saved.id);
      expect(reloaded).toEqual(saved);
    } finally {
      await db.close();
    }
  });

  it('reloads saved charge sheets and runs through a fresh connection', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tribunal-storage-'));
    tempDirectories.push(directory);
    const dataDir = path.join(directory, 'postgres-data');

    const first = await createTestDatabase({ dataDir });
    const saved = await saveChargeSheet(first, TRB_JS_001_CHARGE_SHEET);
    const savedId = saved.id;
    await first.close();

    const second = await createTestDatabase({ dataDir });
    try {
      const reloaded = await getChargeSheet(second, savedId);
      expect(reloaded).toEqual(saved);
    } finally {
      await second.close();
    }
  });

  it('rejects updates and deletes of a saved charge sheet', async () => {
    const db = await createTestDatabase();
    try {
      const saved = await saveChargeSheet(db, TRB_JS_001_CHARGE_SHEET);

      await expectDatabaseError(
        () => db.query('UPDATE charge_sheets SET title = $1 WHERE id = $2', ['Changed', saved.id]),
        {
          code: '23514',
          constraint: 'charge_sheets_immutable',
          message: 'Charge sheets cannot be changed after they are saved.',
        },
      );
      await expectDatabaseError(
        () => db.query('DELETE FROM charge_sheets WHERE id = $1', [saved.id]),
        {
          code: '23514',
          constraint: 'charge_sheets_immutable',
          message: 'Charge sheets cannot be changed after they are saved.',
        },
      );

      expect(await getChargeSheet(db, saved.id)).toEqual(saved);
    } finally {
      await db.close();
    }
  });

  it('rejects a charge sheet that breaks the database list constraints', async () => {
    const db = await createTestDatabase();
    try {
      await expectDatabaseError(
        () =>
          db.query(
            `INSERT INTO charge_sheets (
               case_id, title, source, defendant, affected_party, act, question,
               allowed_verdicts, judgment_type, agreed_facts, open_questions,
               note_to_judges, evidence_rules, exclusions
             ) VALUES (
               'TRB-JS-001', 'Title', 'Source', 'Defendant', 'Affected', 'Act', 'Question',
               ARRAY['JUSTIFIED']::text[], 'Type', ARRAY['Fact']::text[], ARRAY['Question']::text[],
               'Note', ARRAY['Rule']::text[], ARRAY['Exclusion']::text[]
             )`,
          ),
        {
          code: '23514',
          constraint: 'charge_sheets_allowed_verdicts_valid',
        },
      );

      await expectDatabaseError(
        () =>
          db.query(
            `INSERT INTO charge_sheets (
               case_id, title, source, defendant, affected_party, act, question,
               allowed_verdicts, judgment_type, agreed_facts, open_questions,
               note_to_judges, evidence_rules, exclusions
             ) VALUES (
               'TRB-JS-001', 'Title', 'Source', 'Defendant', 'Affected', 'Act', 'Question',
               ARRAY['JUSTIFIED', 'NOT JUSTIFIED']::text[], 'Type',
               array_fill('Fact'::text, ARRAY[21]), ARRAY['Question']::text[],
               'Note', ARRAY['Rule']::text[], ARRAY['Exclusion']::text[]
             )`,
          ),
        {
          code: '23514',
          constraint: 'charge_sheets_agreed_facts_valid',
        },
      );

      await expectDatabaseError(
        () =>
          db.query(
            `INSERT INTO charge_sheets (
               case_id, title, source, defendant, affected_party, act, question,
               allowed_verdicts, judgment_type, agreed_facts, open_questions,
               note_to_judges, evidence_rules, exclusions
             ) VALUES (
               'TRB-JS-001', 'Title', 'Source', 'Defendant', 'Affected', 'Act', 'Question',
               ARRAY['JUSTIFIED', 'NOT JUSTIFIED']::text[], 'Type',
               ARRAY[repeat('a', 1001)], ARRAY['Question']::text[],
               'Note', ARRAY['Rule']::text[], ARRAY['Exclusion']::text[]
             )`,
          ),
        {
          code: '23514',
          constraint: 'charge_sheets_agreed_facts_valid',
        },
      );
    } finally {
      await db.close();
    }
  });
});
