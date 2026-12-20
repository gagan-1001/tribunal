import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import {
  validateChargeSheet,
  type ChargeSheet,
} from '../server/src/validation/charge-sheet.js';

const SECTION_4_3_FIELDS = [
  'caseId',
  'title',
  'source',
  'defendant',
  'affectedParty',
  'act',
  'question',
  'allowedVerdicts',
  'judgmentType',
  'agreedFacts',
  'openQuestions',
  'noteToJudges',
  'evidenceRules',
  'exclusions',
] as const;

function parseCaseChargeSheet(markdown: string): ChargeSheet {
  const lines = markdown.split(/\r?\n/);

  const titleLine = lines.find((line) => line.startsWith('# '));
  if (titleLine === undefined) {
    throw new Error('Missing case title');
  }

  const tableRows = new Map<string, string>();
  for (const line of lines) {
    const match = /^\| ([^|]+?) \| (.+) \|$/.exec(line);
    if (match !== null && match[1] !== 'FIELD' && match[2] !== undefined) {
      tableRows.set(match[1] ?? '', match[2]);
    }
  }

  const row = (label: string): string => {
    const value = tableRows.get(label);
    if (value === undefined) {
      throw new Error(`Missing table row: ${label}`);
    }
    return value;
  };

  const listItems = (heading: string): string[] => {
    const headingIndex = lines.indexOf(`## ${heading}`);
    if (headingIndex < 0) {
      throw new Error(`Missing heading: ${heading}`);
    }
    const items: string[] = [];
    for (let index = headingIndex + 1; index < lines.length; index += 1) {
      const line = lines[index] ?? '';
      if (line === '') {
        if (items.length > 0) {
          break;
        }
        continue;
      }
      if (!line.startsWith('- ')) {
        if (items.length > 0) {
          break;
        }
        throw new Error(`Unexpected line in section: ${heading}`);
      }
      items.push(line.slice(2));
    }
    return items;
  };

  const prefixedLineContent = (prefix: string): string => {
    const line = lines.find((candidate) => candidate.startsWith(prefix));
    if (line === undefined) {
      throw new Error(`Missing line starting with: ${prefix}`);
    }
    return line.slice(prefix.length);
  };

  const verdicts = row('Allowed verdicts').split(' or ');
  if (verdicts[0] !== 'JUSTIFIED' || verdicts[1] !== 'NOT JUSTIFIED' || verdicts.length !== 2) {
    throw new Error('Unexpected allowed verdicts in case file');
  }

  return {
    caseId: row('Case ID'),
    title: titleLine.slice(2),
    source: row('Source'),
    defendant: row('Defendant'),
    affectedParty: row('Deceased'),
    act: row('What happened'),
    question: row('Question'),
    allowedVerdicts: ['JUSTIFIED', 'NOT JUSTIFIED'],
    judgmentType: row('Type of judgment'),
    agreedFacts: listItems('Agreed factual record'),
    openQuestions: listItems('Open questions'),
    noteToJudges: prefixedLineContent('**Note to the judges:** '),
    evidenceRules: listItems('Rules for using evidence'),
    exclusions: [prefixedLineContent('**Not allowed as evidence:** ')],
  };
}

describe('TRB-JS-001 structured charge sheet', () => {
  it('matches every field of docs/case/charge-sheet.md verbatim', async () => {
    const markdown = await readFile(path.resolve('docs/case/charge-sheet.md'), 'utf8');
    const parsed = parseCaseChargeSheet(markdown);

    expect(TRB_JS_001_CHARGE_SHEET).toEqual(parsed);
    for (const field of SECTION_4_3_FIELDS) {
      expect(TRB_JS_001_CHARGE_SHEET[field], `field ${field}`).toEqual(parsed[field]);
    }
  });

  it('has exactly the fields listed in specification section 4.3', () => {
    expect(Object.keys(TRB_JS_001_CHARGE_SHEET).sort()).toEqual([...SECTION_4_3_FIELDS].sort());
  });

  it('is accepted by the charge-sheet validator unchanged', () => {
    const result = validateChargeSheet(TRB_JS_001_CHARGE_SHEET);

    expect(result).toEqual({ ok: true, chargeSheet: TRB_JS_001_CHARGE_SHEET });
  });

  it('is deeply frozen so shared defaults cannot be edited', () => {
    expect(Object.isFrozen(TRB_JS_001_CHARGE_SHEET)).toBe(true);
    expect(Object.isFrozen(TRB_JS_001_CHARGE_SHEET.allowedVerdicts)).toBe(true);
    expect(Object.isFrozen(TRB_JS_001_CHARGE_SHEET.agreedFacts)).toBe(true);
    expect(Object.isFrozen(TRB_JS_001_CHARGE_SHEET.openQuestions)).toBe(true);
    expect(Object.isFrozen(TRB_JS_001_CHARGE_SHEET.evidenceRules)).toBe(true);
    expect(Object.isFrozen(TRB_JS_001_CHARGE_SHEET.exclusions)).toBe(true);
  });
});
