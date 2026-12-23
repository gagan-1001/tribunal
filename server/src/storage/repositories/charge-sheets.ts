import type { SqlClient } from '../database.js';
import {
  CHARGE_SHEET_COLUMNS,
  toStoredChargeSheet,
  type ChargeSheetRow,
} from '../rows.js';
import type { ChargeSheetInput, StoredChargeSheet } from '../types.js';

export async function saveChargeSheet(
  client: SqlClient,
  chargeSheet: ChargeSheetInput,
): Promise<StoredChargeSheet> {
  const result = await client.query<ChargeSheetRow>(
    `INSERT INTO charge_sheets (
       case_id, title, source, defendant, affected_party, act, question,
       allowed_verdicts, judgment_type, agreed_facts, open_questions,
       note_to_judges, evidence_rules, exclusions
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7,
       $8::text[], $9, $10::text[], $11::text[],
       $12, $13::text[], $14::text[]
     )
     RETURNING ${CHARGE_SHEET_COLUMNS}`,
    [
      chargeSheet.caseId,
      chargeSheet.title,
      chargeSheet.source,
      chargeSheet.defendant,
      chargeSheet.affectedParty,
      chargeSheet.act,
      chargeSheet.question,
      [...chargeSheet.allowedVerdicts],
      chargeSheet.judgmentType,
      [...chargeSheet.agreedFacts],
      [...chargeSheet.openQuestions],
      chargeSheet.noteToJudges,
      [...chargeSheet.evidenceRules],
      [...chargeSheet.exclusions],
    ],
  );
  return toStoredChargeSheet(result.rows[0]!);
}

export async function getChargeSheet(
  client: SqlClient,
  id: string,
): Promise<StoredChargeSheet | null> {
  const result = await client.query<ChargeSheetRow>(
    `SELECT ${CHARGE_SHEET_COLUMNS} FROM charge_sheets WHERE id = $1`,
    [id],
  );
  const row = result.rows[0];
  return row === undefined ? null : toStoredChargeSheet(row);
}
