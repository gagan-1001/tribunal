import dotenv from 'dotenv';
import { TRB_JS_001_CHARGE_SHEET } from '../case/trb-js-001.js';
import { loadModelConfig, type ModelConfig } from '../config.js';
import { modelForParticipant } from './participants.js';
import {
  ADVOCATE_IDS,
  ADVOCATE_INFO,
  JUDGE_IDS,
  JUDGE_INFO,
  loadProfiles,
  type AdvocateId,
  type AdvocateProfile,
  type JudgeId,
  type JudgeProfile,
  type LoadedProfiles,
} from '../profiles/index.js';
import { validateChargeSheet, type ChargeSheet } from '../validation/charge-sheet.js';
import {
  validateAdvocateOutput,
  validateJudgeOutput,
  type AdvocateOutput,
} from '../validation/outputs.js';
import { OpenRouterClient } from './openrouter.js';
import { buildInputSnapshot } from './snapshot.js';

dotenv.config({ quiet: true });

type ProbeAgent = { readonly kind: 'advocate'; readonly id: AdvocateId } | { readonly kind: 'judge'; readonly id: JudgeId };

function parseAgent(argument: string | undefined): ProbeAgent | undefined {
  if (argument === undefined) {
    return undefined;
  }
  if ((ADVOCATE_IDS as readonly string[]).includes(argument)) {
    return { kind: 'advocate', id: argument as AdvocateId };
  }
  if ((JUDGE_IDS as readonly string[]).includes(argument)) {
    return { kind: 'judge', id: argument as JudgeId };
  }
  return undefined;
}

function parseVersion(args: readonly string[]): 1 | 2 | undefined {
  const index = args.indexOf('--version');
  if (index === -1) {
    return 1;
  }
  const raw = args[index + 1];
  return raw === '1' ? 1 : raw === '2' ? 2 : undefined;
}

function usage(): string {
  return [
    'Usage: npm run model:probe -- <agent> [--version 1|2]',
    `Advocates: ${ADVOCATE_IDS.join(', ')}`,
    `Judges: ${JUDGE_IDS.join(', ')}`,
    'Version defaults to 1.',
  ].join('\n');
}

/**
 * Clearly labelled sample advocate arguments so a judge probe has the four
 * valid arguments its prompt requires. They are test data, not Tribunal output.
 */
function sampleAdvocateOutputs(): Readonly<Record<AdvocateId, AdvocateOutput>> {
  const make = (id: AdvocateId): AdvocateOutput => {
    const info = ADVOCATE_INFO[id];
    const label = `[SAMPLE ARGUMENT for ${info.name} (${info.side}) - test data only, not a real advocate answer]`;
    return {
      position: `${label} This sample position stands in for the advocate's real position.`,
      points: [
        { text: `${label} Sample point 1.`, factRefs: [1] },
        { text: `${label} Sample point 2.`, factRefs: [2] },
        { text: `${label} Sample point 3.`, factRefs: [3] },
      ],
      objection: `${label} Sample objection.`,
      answer: `${label} Sample answer.`,
      doubt: `${label} Sample doubt.`,
      closing: `${label} Sample closing.`,
    };
  };

  return {
    'jon-snow': make('jon-snow'),
    'tyrion-lannister': make('tyrion-lannister'),
    'daenerys-targaryen': make('daenerys-targaryen'),
    'grey-worm': make('grey-worm'),
  };
}

function printMetadata(modelRequested: string, metadata: {
  readonly responseId?: string;
  readonly modelUsed?: string;
  readonly finishReason?: string;
  readonly promptTokens?: number;
  readonly completionTokens?: number;
  readonly totalTokens?: number;
  readonly durationMs: number;
}): void {
  console.log('--- Provider metadata ---');
  console.log(`Model requested: ${modelRequested}`);
  if (metadata.modelUsed === undefined) {
    console.log('Model used: not reported by the provider');
  } else if (metadata.modelUsed === modelRequested) {
    console.log(`Model used: ${metadata.modelUsed}`);
  } else {
    console.log(`Model used: ${metadata.modelUsed} (DIFFERENT from the requested model)`);
  }
  if (metadata.responseId !== undefined) {
    console.log(`Response ID: ${metadata.responseId}`);
  }
  if (metadata.finishReason !== undefined) {
    console.log(`Finish reason: ${metadata.finishReason}`);
  }
  console.log(
    `Tokens: prompt ${metadata.promptTokens ?? 'n/a'}, completion ${metadata.completionTokens ?? 'n/a'}, total ${metadata.totalTokens ?? 'n/a'}`,
  );
  console.log(`Duration: ${metadata.durationMs} ms`);
}

async function run(): Promise<number> {
  const agent = parseAgent(process.argv[2]);
  const version = parseVersion(process.argv.slice(2));
  if (agent === undefined || version === undefined) {
    console.error(usage());
    return 1;
  }

  let config: ModelConfig;
  try {
    config = loadModelConfig(process.env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Invalid model configuration.');
    return 1;
  }

  const validated = validateChargeSheet(TRB_JS_001_CHARGE_SHEET);
  if (!validated.ok) {
    console.error('The built-in TRB-JS-001 charge sheet is invalid; nothing was called.');
    return 1;
  }
  const chargeSheet: ChargeSheet = validated.chargeSheet;

  let profiles: LoadedProfiles;
  try {
    profiles = await loadProfiles();
  } catch (error) {
    console.error(
      `Could not load the case profiles: ${error instanceof Error ? error.message : 'unknown error'}`,
    );
    return 1;
  }

  const profile: AdvocateProfile | JudgeProfile =
    agent.kind === 'advocate' ? profiles.advocates[agent.id] : profiles.judges[agent.id];
  const agentName = agent.kind === 'advocate' ? ADVOCATE_INFO[agent.id].name : JUDGE_INFO[agent.id].name;

  const snapshot = buildInputSnapshot({
    chargeSheet,
    chargeSheetId: TRB_JS_001_CHARGE_SHEET.caseId,
    profile,
    modelId: modelForParticipant(version, agent.id, config.openRouterModel),
    ...(agent.kind === 'judge' ? { advocateOutputs: sampleAdvocateOutputs() } : {}),
  });

  console.log('Tribunal model probe - TEST ONLY, not a Tribunal result.');
  console.log(`Agent: ${agent.id} (${agent.kind}) - ${agentName}`);
  console.log(`Version: ${version}`);
  if (agent.kind === 'judge') {
    console.log('The four advocate arguments in this request are clearly labelled sample test data.');
  }
  console.log(`Model requested: ${snapshot.modelId}`);
  console.log('Making exactly one live call, with no automatic retry...');

  const client = new OpenRouterClient({
    apiKey: config.openRouterApiKey,
    timeoutMs: config.modelCallTimeoutMs,
  });
  const result = await client.call(snapshot);

  if (!result.ok) {
    console.log(`Model call FAILED [${result.failure.code}]: ${result.failure.summary}`);
    console.log(`Safe details: ${JSON.stringify(result.failure.details, null, 2)}`);
    return 1;
  }

  console.log('--- Raw answer (unchanged) ---');
  console.log(result.answer.text);

  console.log('--- Validation ---');
  const validation =
    profile.kind === 'advocate'
      ? validateAdvocateOutput(result.answer.text, chargeSheet)
      : validateJudgeOutput(result.answer.text, chargeSheet);
  if (validation.ok) {
    console.log(`${profile.kind === 'advocate' ? 'AdvocateOutput' : 'JudgeOutput'}: VALID`);
  } else {
    console.log(`${profile.kind === 'advocate' ? 'AdvocateOutput' : 'JudgeOutput'}: INVALID`);
    for (const issue of validation.errors) {
      console.log(`- ${issue.field}: ${issue.message}`);
    }
  }

  printMetadata(snapshot.modelId, result.answer.metadata);
  console.log('Remember: this is a test of the model connection, not a Tribunal result.');
  return 0;
}

process.exitCode = await run();
