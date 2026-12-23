import {
  AGENT_KEYS,
  type AgentKey,
  type TribunalVersion,
} from '../storage/types.js';

/**
 * The two approved Tribunal versions.
 *
 * Version 1: one model, `OPENROUTER_MODEL`, plays all seven participants.
 * Version 2: each participant is played by a different model, listed below.
 *
 * This is the only place where the version 2 models are chosen. Everything
 * else - charge sheet, profiles, sequence, prompts and output formats - is
 * shared by both versions.
 */
export const VERSION_TWO_MODELS: Readonly<Record<AgentKey, string>> = Object.freeze({
  'jon-snow': 'z-ai/glm-5.3',
  'tyrion-lannister': 'google/gemini-3.1-flash-lite',
  'daenerys-targaryen': 'mistralai/mistral-large-2512',
  'grey-worm': 'openai/gpt-oss-120b',
  'judge-a': 'deepseek/deepseek-v4-pro',
  'judge-b': 'qwen/qwen3.7-plus',
  'judge-c': 'minimax/minimax-m3',
});

export const VERSION_DESCRIPTIONS: Readonly<Record<TribunalVersion, string>> = Object.freeze({
  1: 'One model plays all seven participants: the four advocates and the three judges.',
  2: 'Each of the seven participants is played by a different model.',
});

/** The exact model for one participant in one version. */
export function modelForParticipant(
  version: TribunalVersion,
  agentKey: AgentKey,
  versionOneModel: string,
): string {
  return version === 1 ? versionOneModel : VERSION_TWO_MODELS[agentKey];
}

/** All seven participant models for one version, keyed by participant. */
export function modelsForVersion(
  version: TribunalVersion,
  versionOneModel: string,
): Readonly<Record<AgentKey, string>> {
  const models = {} as Record<AgentKey, string>;
  for (const agentKey of AGENT_KEYS) {
    models[agentKey] = modelForParticipant(version, agentKey, versionOneModel);
  }
  return Object.freeze(models);
}

/**
 * Every reason the version 2 table is not exactly seven different models, one
 * per participant. It is empty for the approved table.
 */
export function versionTwoModelProblems(
  models: Readonly<Record<string, string | undefined>> = VERSION_TWO_MODELS,
): readonly string[] {
  const problems: string[] = [];
  const usedBy = new Map<string, string>();

  for (const agentKey of AGENT_KEYS) {
    const model = models[agentKey];
    if (typeof model !== 'string' || model.trim() === '') {
      problems.push(`Version 2 has no model for "${agentKey}".`);
      continue;
    }
    const previous = usedBy.get(model);
    if (previous !== undefined) {
      problems.push(
        `Version 2 uses the same model "${model}" for "${previous}" and "${agentKey}"; each participant needs a different model.`,
      );
      continue;
    }
    usedBy.set(model, agentKey);
  }

  return problems;
}

/** Stops startup when version 2 would not use seven different models. */
export function assertVersionTwoModelsAreDistinct(
  models: Readonly<Record<string, string | undefined>> = VERSION_TWO_MODELS,
): void {
  const problems = versionTwoModelProblems(models);
  if (problems.length > 0) {
    throw new Error(
      `Version 2 must use seven different models, one for each participant:\n${problems
        .map((problem) => `- ${problem}`)
        .join('\n')}`,
    );
  }
}
