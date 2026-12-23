import { describe, expect, it } from 'vitest';
import {
  devCallResult,
  versionForModel,
} from '../scripts/dev-simulated-replies.js';
import { TRB_JS_001_CHARGE_SHEET } from '../server/src/case/trb-js-001.js';
import { VERSION_TWO_MODELS } from '../server/src/model/participants.js';
import {
  ADVOCATE_KEYS,
  JUDGE_KEYS,
  type AgentKey,
} from '../server/src/storage/types.js';
import {
  validateAdvocateOutput,
  validateJudgeOutput,
} from '../server/src/validation/outputs.js';

const VERSION_ONE_MODEL = 'simulated/version-one-model';

function modelFor(agentKey: AgentKey, version: 1 | 2): string {
  return version === 1 ? VERSION_ONE_MODEL : VERSION_TWO_MODELS[agentKey];
}

function isJudge(agentKey: AgentKey): boolean {
  return (JUDGE_KEYS as readonly string[]).includes(agentKey);
}

function answerText(result: ReturnType<typeof devCallResult>): string {
  if (!result.ok) throw new Error('Expected a successful simulated answer');
  return result.answer.text;
}

describe('dev:simulated answers', () => {
  it('has a valid answer for every agent, version and repeated run', () => {
    for (const version of [1, 2] as const) {
      for (const agentKey of [...ADVOCATE_KEYS, ...JUDGE_KEYS]) {
        for (const callNumber of [1, 2, 3, 4, 5]) {
          const result = devCallResult(
            { profileId: agentKey, modelId: modelFor(agentKey, version) },
            callNumber,
            'all-succeed',
          );
          const text = answerText(result);
          const validation = isJudge(agentKey)
            ? validateJudgeOutput(text, TRB_JS_001_CHARGE_SHEET)
            : validateAdvocateOutput(text, TRB_JS_001_CHARGE_SHEET);
          expect(
            validation.ok,
            `${agentKey} version ${version} call ${callNumber}: ${
              validation.ok ? '' : JSON.stringify(validation.errors)
            }`,
          ).toBe(true);
        }
      }
    }
  });

  it('uses different wording for each agent and each version', () => {
    const jonVersionOne = answerText(
      devCallResult({ profileId: 'jon-snow', modelId: VERSION_ONE_MODEL }, 1, 'all-succeed'),
    );
    const jonVersionTwo = answerText(
      devCallResult(
        { profileId: 'jon-snow', modelId: VERSION_TWO_MODELS['jon-snow'] },
        1,
        'all-succeed',
      ),
    );
    const tyrionVersionTwo = answerText(
      devCallResult(
        { profileId: 'tyrion-lannister', modelId: VERSION_TWO_MODELS['tyrion-lannister'] },
        1,
        'all-succeed',
      ),
    );

    expect(jonVersionOne).not.toBe(jonVersionTwo);
    expect(jonVersionTwo).not.toBe(tyrionVersionTwo);
    expect(versionForModel(VERSION_ONE_MODEL)).toBe(1);
    expect(versionForModel(VERSION_TWO_MODELS['judge-b'])).toBe(2);
  });

  it('fails once and then succeeds in the retry scenarios', () => {
    const jonTarget = { profileId: 'jon-snow', modelId: VERSION_ONE_MODEL };
    const firstJon = devCallResult(jonTarget, 1, 'advocate-retry');
    expect(firstJon.ok).toBe(true);
    if (!firstJon.ok) return;
    expect(validateAdvocateOutput(firstJon.answer.text, TRB_JS_001_CHARGE_SHEET).ok).toBe(false);
    expect(devCallResult(jonTarget, 2, 'advocate-retry').ok).toBe(true);

    const judgeTarget = {
      profileId: 'judge-b',
      modelId: VERSION_TWO_MODELS['judge-b'],
    };
    const firstJudge = devCallResult(judgeTarget, 1, 'judge-retry');
    expect(firstJudge.ok).toBe(true);
    if (!firstJudge.ok) return;
    expect(validateJudgeOutput(firstJudge.answer.text, TRB_JS_001_CHARGE_SHEET).ok).toBe(false);
    expect(devCallResult(judgeTarget, 2, 'judge-retry').ok).toBe(true);
  });

  it('keeps failing all advocates in the all-advocates-fail scenario', () => {
    for (const advocate of ADVOCATE_KEYS) {
      const result = devCallResult(
        { profileId: advocate, modelId: VERSION_ONE_MODEL },
        1,
        'all-advocates-fail',
      );
      expect(result.ok).toBe(false);
    }
    expect(
      devCallResult(
        { profileId: 'judge-a', modelId: VERSION_ONE_MODEL },
        1,
        'all-advocates-fail',
      ).ok,
    ).toBe(true);
  });
});
