// Display labels for the fixed Tribunal roles. Presentation only: the server
// registry stays the authority on which agent runs and with which profile.
import type {
  AdvocateId,
  AgentStatus,
  ChargeSheetIssue,
  JudgeId,
  RunStage,
  Side,
} from './api/types';

export const ADVOCATE_SIDES: Readonly<Record<AdvocateId, Side>> = {
  'jon-snow': 'Defense',
  'tyrion-lannister': 'Defense',
  'daenerys-targaryen': 'Prosecution',
  'grey-worm': 'Prosecution',
};

export const JUDGE_BASIS: Readonly<Record<JudgeId, string>> = {
  'judge-a': 'Immanuel Kant: duty and right',
  'judge-b': 'John Stuart Mill: harm and liberty',
  'judge-c': 'Hannah Arendt: power and responsibility',
};

export const STATUS_LABELS: Readonly<Record<AgentStatus, string>> = {
  NOT_STARTED: 'Not started',
  PENDING: 'Pending',
  RUNNING: 'Running',
  COMPLETED: 'Completed and validated',
  FAILED: 'Failed',
};

export function isJudgeId(id: string): id is JudgeId {
  return id === 'judge-a' || id === 'judge-b' || id === 'judge-c';
}

/**
 * The form's own labels for the charge-sheet fields, used only for display.
 * The server keeps its internal field names and messages unchanged.
 */
const CHARGE_SHEET_FIELD_LABELS: Readonly<
  Record<string, { readonly label: string; readonly itemLabel?: string }>
> = {
  chargeSheet: { label: 'Charge sheet' },
  version: { label: 'Version' },
  caseId: { label: 'Case ID' },
  title: { label: 'Case title' },
  source: { label: 'Source' },
  defendant: { label: 'Defendant' },
  affectedParty: { label: 'Affected party' },
  act: { label: 'Act' },
  question: { label: 'Exact question' },
  allowedVerdicts: { label: 'Allowed verdicts', itemLabel: 'Allowed verdict' },
  judgmentType: { label: 'Judgment type' },
  agreedFacts: { label: 'Agreed facts', itemLabel: 'Agreed fact' },
  openQuestions: { label: 'Open questions', itemLabel: 'Open question' },
  noteToJudges: { label: 'Note to judges' },
  evidenceRules: { label: 'Evidence rules', itemLabel: 'Evidence rule' },
  exclusions: { label: 'Exclusions', itemLabel: 'Exclusion' },
};

/** Rewrites internal field names to the form's labels for the browser only. */
export function friendlyIssueMessage(issue: ChargeSheetIssue): string {
  const labels = CHARGE_SHEET_FIELD_LABELS[issue.field];
  if (labels === undefined) return issue.message;
  let message = issue.message;
  if (labels.itemLabel !== undefined) {
    const itemPattern = new RegExp(`\\b${issue.field} item (\\d+)\\b`, 'gu');
    message = message.replace(itemPattern, (_match, number: string) => `${labels.itemLabel} ${number}`);
  }
  const fieldPattern = new RegExp(`\\b${issue.field}\\b`, 'gu');
  return message.replace(fieldPattern, () => labels.label);
}

export function stageLabel(stage: RunStage): string {
  switch (stage) {
    case 'ADVOCATE':
      return 'Advocate stage';
    case 'JUDGE':
      return 'Judge stage';
    case 'COMPLETED':
      return 'All stages completed';
  }
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}

/** A short, verdict-free state label for the run list. */
export function runStateLabel(run: {
  readonly stage: RunStage;
  readonly active: boolean;
  readonly completedAt: string | null;
}): string {
  if (run.completedAt !== null) return 'Complete';
  if (run.active) return `In progress (${stageLabel(run.stage).toLowerCase()})`;
  return 'Stopped incomplete';
}
