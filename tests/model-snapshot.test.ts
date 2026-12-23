import { describe, expect, it } from 'vitest';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import { MODEL_GENERATION_SETTINGS } from '../server/src/model/settings.js';
import { buildInputSnapshot } from '../server/src/model/snapshot.js';
import { loadProfiles, type AdvocateId } from '../server/src/profiles/index.js';
import {
  ADVOCATE_OUTPUT_FORMAT,
  JUDGE_OUTPUT_FORMAT,
  PromptBuildError,
  buildAdvocatePrompt,
  buildJudgePrompt,
} from '../server/src/prompting/index.js';
import { validateChargeSheet, type ChargeSheet } from '../server/src/validation/charge-sheet.js';
import type { AdvocateOutput } from '../server/src/validation/outputs.js';

const MODEL_ID = 'z-ai/glm-5.3:free';

async function loadFixtures(): Promise<{ chargeSheet: ChargeSheet; profiles: Awaited<ReturnType<typeof loadProfiles>> }> {
  const validated = validateChargeSheet(TRB_JS_001_CHARGE_SHEET);
  if (!validated.ok) {
    throw new Error('TRB-JS-001 should be valid in this test');
  }
  return { chargeSheet: validated.chargeSheet, profiles: await loadProfiles() };
}

function sampleAdvocateOutput(label: string): AdvocateOutput {
  return {
    position: `${label} position`,
    points: [
      { text: `${label} point 1`, factRefs: [1] },
      { text: `${label} point 2`, factRefs: [2] },
      { text: `${label} point 3`, factRefs: [3] },
    ],
    objection: `${label} objection`,
    answer: `${label} answer`,
    doubt: `${label} doubt`,
    closing: `${label} closing`,
  };
}

function sampleAdvocateOutputs(): Record<AdvocateId, AdvocateOutput> {
  return {
    'jon-snow': sampleAdvocateOutput('jon-snow-sample'),
    'tyrion-lannister': sampleAdvocateOutput('tyrion-lannister-sample'),
    'daenerys-targaryen': sampleAdvocateOutput('daenerys-targaryen-sample'),
    'grey-worm': sampleAdvocateOutput('grey-worm-sample'),
  };
}

describe('buildInputSnapshot', () => {
  it('builds an advocate snapshot from the step 4 prompt with the schema, model and settings', async () => {
    const { chargeSheet, profiles } = await loadFixtures();
    const profile = profiles.advocates['jon-snow'];

    const snapshot = buildInputSnapshot({
      chargeSheet,
      chargeSheetId: 'TRB-JS-001',
      profile,
      modelId: MODEL_ID,
    });

    expect(snapshot.modelId).toBe(MODEL_ID);
    expect(snapshot.profileId).toBe('jon-snow');
    expect(snapshot.chargeSheetId).toBe('TRB-JS-001');
    expect(snapshot.messages).toEqual(
      buildAdvocatePrompt(chargeSheet, profile, ADVOCATE_OUTPUT_FORMAT),
    );
    expect(snapshot.responseSchema).toBe(ADVOCATE_OUTPUT_FORMAT.schema);
    expect(snapshot.generationSettings).toBe(MODEL_GENERATION_SETTINGS);
    expect(snapshot.generationSettings).toEqual({ temperature: 0, max_tokens: 16000 });
    expect(snapshot.generationSettings.max_tokens).toBe(16000);
  });

  it('builds a judge snapshot from the four advocate outputs and its own profile', async () => {
    const { chargeSheet, profiles } = await loadFixtures();
    const profile = profiles.judges['judge-a'];
    const advocateOutputs = sampleAdvocateOutputs();

    const snapshot = buildInputSnapshot({
      chargeSheet,
      chargeSheetId: 'TRB-JS-001',
      profile,
      modelId: MODEL_ID,
      advocateOutputs,
    });

    expect(snapshot.profileId).toBe('judge-a');
    expect(snapshot.messages).toEqual(
      buildJudgePrompt(chargeSheet, advocateOutputs, profile, JUDGE_OUTPUT_FORMAT),
    );
    expect(snapshot.responseSchema).toBe(JUDGE_OUTPUT_FORMAT.schema);
    const judgeMaterial = snapshot.messages.map((message) => message.content).join('\n');
    for (const output of Object.values(advocateOutputs)) {
      expect(judgeMaterial).toContain(output.position);
    }
  });

  it('contains no API key or secret field', async () => {
    const { chargeSheet, profiles } = await loadFixtures();

    const snapshot = buildInputSnapshot({
      chargeSheet,
      chargeSheetId: 'TRB-JS-001',
      profile: profiles.advocates['tyrion-lannister'],
      modelId: MODEL_ID,
    });

    expect(Object.keys(snapshot).sort()).toEqual([
      'chargeSheetId',
      'generationSettings',
      'messages',
      'modelId',
      'profileId',
      'responseSchema',
    ]);
    expect(JSON.stringify(snapshot)).not.toMatch(/sk-or-|api[_-]?key|authorization/i);
    expect(Object.isFrozen(snapshot)).toBe(true);
  });

  it('refuses a judge snapshot without the four advocate outputs', async () => {
    const { chargeSheet, profiles } = await loadFixtures();

    expect(() =>
      buildInputSnapshot({
        chargeSheet,
        chargeSheetId: 'TRB-JS-001',
        profile: profiles.judges['judge-b'],
        modelId: MODEL_ID,
      }),
    ).toThrow(PromptBuildError);
  });
});
