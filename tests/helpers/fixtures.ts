import type {
  AdvocateKey,
  InputSnapshot,
  JudgeKey,
} from '../../server/src/storage/types.js';

export function makeSnapshot(agentKey: string, text: string): InputSnapshot {
  return {
    modelId: 'z-ai/glm-5.3:free',
    profileId: agentKey,
    chargeSheetId: 'charge-sheet-placeholder',
    messages: [{ role: 'user', content: text }],
    responseSchema: { type: 'object', required: ['position'] },
    generationSettings: { temperature: 0 },
  };
}

export function makeAdvocateSnapshots(): Record<AdvocateKey, InputSnapshot> {
  return {
    'jon-snow': makeSnapshot('jon-snow', 'jon-snow-input-sentinel'),
    'tyrion-lannister': makeSnapshot('tyrion-lannister', 'tyrion-lannister-input-sentinel'),
    'daenerys-targaryen': makeSnapshot(
      'daenerys-targaryen',
      'daenerys-targaryen-input-sentinel',
    ),
    'grey-worm': makeSnapshot('grey-worm', 'grey-worm-input-sentinel'),
  };
}

export function makeJudgeSnapshots(): Record<JudgeKey, InputSnapshot> {
  return {
    'judge-a': makeSnapshot('judge-a', 'judge-a-input-sentinel'),
    'judge-b': makeSnapshot('judge-b', 'judge-b-input-sentinel'),
    'judge-c': makeSnapshot('judge-c', 'judge-c-input-sentinel'),
  };
}
