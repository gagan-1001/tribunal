import {
  ADVOCATE_OUTPUT_FORMAT,
  JUDGE_OUTPUT_FORMAT,
  PromptBuildError,
  buildAdvocatePrompt,
  buildJudgePrompt,
  type OutputFormat,
  type PromptMessage,
} from '../prompting/index.js';
import type { AdvocateId, AdvocateProfile, JudgeProfile } from '../profiles/index.js';
import type { InputSnapshot } from '../storage/types.js';
import type { ChargeSheet } from '../validation/charge-sheet.js';
import type { AdvocateOutput } from '../validation/outputs.js';
import { MODEL_GENERATION_SETTINGS } from './settings.js';

export interface BuildInputSnapshotOptions {
  readonly chargeSheet: ChargeSheet;
  readonly chargeSheetId: string;
  readonly profile: AdvocateProfile | JudgeProfile;
  readonly modelId: string;
  /** Required for a judge profile: exactly the four validated advocate outputs. */
  readonly advocateOutputs?: Readonly<Record<AdvocateId, AdvocateOutput>>;
}

/**
 * Builds the exact request snapshot saved before a provider call: the step 4
 * prompt for this agent, its output schema, the configured model and the
 * documented generation settings. It never contains an API key.
 */
export function buildInputSnapshot(options: BuildInputSnapshotOptions): InputSnapshot {
  const format: OutputFormat =
    options.profile.kind === 'advocate' ? ADVOCATE_OUTPUT_FORMAT : JUDGE_OUTPUT_FORMAT;

  let messages: readonly PromptMessage[];
  if (options.profile.kind === 'advocate') {
    messages = buildAdvocatePrompt(options.chargeSheet, options.profile, format);
  } else {
    if (options.advocateOutputs === undefined) {
      throw new PromptBuildError('Judge snapshot requires the four advocate outputs.');
    }
    messages = buildJudgePrompt(
      options.chargeSheet,
      options.advocateOutputs,
      options.profile,
      format,
    );
  }

  return Object.freeze({
    modelId: options.modelId,
    profileId: options.profile.id,
    chargeSheetId: options.chargeSheetId,
    messages: Object.freeze(
      messages.map((message) =>
        Object.freeze({ role: message.role, content: message.content }),
      ),
    ),
    responseSchema: format.schema,
    generationSettings: MODEL_GENERATION_SETTINGS,
  });
}
