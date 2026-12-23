import type { CaseInfo } from '../../../shared/api.js';
import { TRB_JS_001_CHARGE_SHEET } from '../case/trb-js-001.js';
import { ADVOCATE_IDS, ADVOCATE_INFO, JUDGE_IDS, JUDGE_INFO } from '../profiles/index.js';
import {
  CHARGE_SHEET_LIST_LIMITS,
  CHARGE_SHEET_TEXT_LIMITS,
} from '../validation/charge-sheet.js';

/** The exact notice shown wherever a charge sheet can be entered. */
export const PUBLIC_NOTICE =
  'Do not enter personal or confidential information. Runs are public and text is sent to an external model provider.';

export function buildCaseInfo(): CaseInfo {
  const chargeSheet = TRB_JS_001_CHARGE_SHEET;
  return {
    chargeSheet: {
      caseId: chargeSheet.caseId,
      title: chargeSheet.title,
      source: chargeSheet.source,
      defendant: chargeSheet.defendant,
      affectedParty: chargeSheet.affectedParty,
      act: chargeSheet.act,
      question: chargeSheet.question,
      allowedVerdicts: [...chargeSheet.allowedVerdicts],
      judgmentType: chargeSheet.judgmentType,
      agreedFacts: [...chargeSheet.agreedFacts],
      openQuestions: [...chargeSheet.openQuestions],
      noteToJudges: chargeSheet.noteToJudges,
      evidenceRules: [...chargeSheet.evidenceRules],
      exclusions: [...chargeSheet.exclusions],
    },
    limits: {
      text: { ...CHARGE_SHEET_TEXT_LIMITS },
      lists: {
        agreedFacts: { ...CHARGE_SHEET_LIST_LIMITS.agreedFacts },
        openQuestions: { ...CHARGE_SHEET_LIST_LIMITS.openQuestions },
        evidenceRules: { ...CHARGE_SHEET_LIST_LIMITS.evidenceRules },
        exclusions: { ...CHARGE_SHEET_LIST_LIMITS.exclusions },
      },
    },
    notice: PUBLIC_NOTICE,
    advocates: ADVOCATE_IDS.map((id) => ({
      id,
      name: ADVOCATE_INFO[id].name,
      side: ADVOCATE_INFO[id].side,
    })),
    judges: JUDGE_IDS.map((id) => ({
      id,
      name: JUDGE_INFO[id].name,
      philosophicalBasis: JUDGE_INFO[id].philosophicalBasis,
    })),
  };
}
