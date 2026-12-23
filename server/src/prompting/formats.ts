import { ADVOCATE_OUTPUT_SCHEMA, JUDGE_OUTPUT_SCHEMA } from '../validation/outputs.js';

export interface OutputFormat {
  readonly kind: 'advocate' | 'judge';
  readonly name: string;
  readonly text: string;
  readonly schema: Readonly<Record<string, unknown>>;
}

const ADVOCATE_FORMAT_TEXT = `Return exactly one JSON object and nothing else. Use exactly these fields and no others:
{
  "position": "one sentence stating whether Jon's killing was justified and why",
  "points": [
    { "text": "first point", "factRefs": [<agreed fact numbers>] },
    { "text": "second point", "factRefs": [<agreed fact numbers>] },
    { "text": "third point", "factRefs": [<agreed fact numbers>] }
  ],
  "objection": "the strongest point against your position, stated fairly",
  "answer": "your answer to that objection",
  "doubt": "one unclear fact or hypothetical possibility that could change the outcome",
  "closing": "closing argument of 120 words or fewer"
}
- "points" must contain exactly 3 items. Each item must contain exactly "text" and "factRefs", and "text" must be non-empty.
- Each "factRefs" placeholder stands for a non-empty list of unique whole numbers. List only agreed facts that directly support that point. Each number must be an agreed fact number from 1 to the number of agreed facts in the charge sheet.
- "position", "objection", "answer", "doubt" and "closing" must be non-empty text.
- "closing" must be 120 words or fewer, counted by splitting on whitespace. This is the only hard length limit.
- Write each point, objection and answer in about 2 to 4 sentences, in plain language a first-time reader can follow.
- Do not add, omit or rename fields. Do not use null. Do not add prose, comments or a Markdown code fence.`;

const JUDGE_FORMAT_TEXT = `Return exactly one JSON object and nothing else. Use exactly these fields and no others:
{
  "verdict": "<exactly one of the two allowed verdicts>",
  "mainPrinciple": "the principle from your profile that matters most to this decision",
  "reasons": [
    { "text": "first reason", "factRefs": [<agreed fact numbers>] },
    { "text": "second reason", "factRefs": [<agreed fact numbers>] }
  ],
  "objection": "the strongest objection to your conclusion, stated fairly",
  "answer": "your answer to that objection",
  "doubt": "the specific factual assumption that would most likely change your verdict if it were wrong"
}
- "verdict" must be exactly "JUSTIFIED" or exactly "NOT JUSTIFIED". It must contain no other text, no surrounding spaces, no different letter case and no comments.
- "reasons" must contain at least 2 items. Each item must contain exactly "text" and "factRefs", and "text" must be non-empty.
- Each "factRefs" placeholder stands for a non-empty list of unique whole numbers. List only agreed facts that directly support that reason. Each number must be an agreed fact number from 1 to the number of agreed facts in the charge sheet.
- "mainPrinciple", "objection", "answer" and "doubt" must be non-empty text.
- Write each reason, objection and answer in about 2 to 4 sentences, in plain language a first-time reader can follow.
- Do not add, omit or rename fields. Do not use null. Do not add prose, comments or a Markdown code fence.`;

export const ADVOCATE_OUTPUT_FORMAT: OutputFormat = Object.freeze({
  kind: 'advocate',
  name: 'AdvocateOutput',
  text: ADVOCATE_FORMAT_TEXT,
  schema: ADVOCATE_OUTPUT_SCHEMA,
});

export const JUDGE_OUTPUT_FORMAT: OutputFormat = Object.freeze({
  kind: 'judge',
  name: 'JudgeOutput',
  text: JUDGE_FORMAT_TEXT,
  schema: JUDGE_OUTPUT_SCHEMA,
});
