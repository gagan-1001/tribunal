/**
 * Development-only scripted answers for `npm run dev:simulated`.
 *
 * Answers are generated on demand, so they are never used up: every run,
 * retry and version gets an answer. Each agent and version has its own
 * wording, and every answer is long enough to look like a real Tribunal
 * response while still passing the strict validators.
 */
import {
  modelFailure,
  type ModelCallResult,
  type ModelClient,
} from '../server/src/model/types.js';
import { VERSION_TWO_MODELS } from '../server/src/model/participants.js';
import { ADVOCATE_INFO, JUDGE_INFO } from '../server/src/profiles/index.js';
import type { InputSnapshot } from '../server/src/storage/types.js';

export const DEV_SCENARIOS = [
  'all-succeed',
  'advocate-retry',
  'judge-retry',
  'all-advocates-fail',
  'daily-limit',
] as const;

export type DevScenario = (typeof DEV_SCENARIOS)[number];

export const DEV_SCENARIO_DESCRIPTIONS: Readonly<Record<DevScenario, string>> = {
  'all-succeed': 'all seven agents succeed; the three judges give differing verdicts',
  'advocate-retry': 'Jon Snow fails once, then succeeds when retried',
  'judge-retry': 'Judge B fails once, then succeeds when retried',
  'all-advocates-fail': 'all four advocates fail; no judge starts',
  'daily-limit': 'the daily call limit is already reached, so a run is refused',
};

export interface DevReplyTarget {
  readonly profileId: string;
  readonly modelId: string;
}

export function versionForModel(modelId: string): 1 | 2 {
  return (Object.values(VERSION_TWO_MODELS) as string[]).includes(modelId) ? 2 : 1;
}

const ADVOCATE_FOCUS: Readonly<Record<string, string>> = {
  'jon-snow':
    'what Jon knew in the throne room and what he could sensibly expect next',
  'tyrion-lannister':
    'the likely consequences of leaving Daenerys in command, weighed against the alternatives Jon had',
  'daenerys-targaryen':
    'the absence of a trial, warning or public authority before the killing',
  'grey-worm':
    'the unlawful private killing of a ruler and the duty owed to the dead and the living',
};

const ADVOCATE_REFS: Readonly<Record<string, readonly [number, number, number]>> = {
  'jon-snow': [5, 6, 7],
  'tyrion-lannister': [4, 5, 8],
  'daenerys-targaryen': [2, 6, 3],
  'grey-worm': [3, 6, 7],
};

const JUDGE_PRINCIPLE: Readonly<Record<string, string>> = {
  'judge-a': 'the rule behind the action and equal respect for every person',
  'judge-b': 'the likelihood and severity of future harm, and the liberty of individuals',
  'judge-c':
    'the relationship between political power and violence, and personal responsibility',
};

const JUDGE_REFERENCE: Readonly<Record<string, readonly [number, number]>> = {
  'judge-a': [1, 6],
  'judge-b': [2, 4],
  'judge-c': [3, 5],
};

function versionVoice(version: 1 | 2, name: string): string {
  return version === 1
    ? 'In this version the same model plays every participant, so I keep the whole record together as one voice.'
    : `In this version each participant has a different model, and I answer only as ${name}.`;
}

function advocateAnswer(profileId: string, version: 1 | 2): ModelCallResult {
  const info = ADVOCATE_INFO[profileId as keyof typeof ADVOCATE_INFO];
  const focus = ADVOCATE_FOCUS[profileId] ?? 'the agreed facts';
  const [first, second, third] = ADVOCATE_REFS[profileId] ?? [1, 2, 3];
  const voice = versionVoice(version, info.name);
  const side = info.side === 'Defense' ? 'justified' : 'not justified';

  const output = {
    position: `${info.side}: judged by ${focus}, the killing was ${side}. ${voice}`,
    points: [
      {
        text: `${voice} First, the agreed record shows what Jon understood at the time: ${focus}. That supports the ${info.side.toLowerCase()}'s view of the decision, not a hindsight judgment.`,
        factRefs: [first],
      },
      {
        text: `Second, the facts also show the pressure and the limited options around Jon. A reasonable person in his place had to weigh immediate danger against the cost of waiting.`,
        factRefs: [second],
      },
      {
        text: `Third, the later consequences do not decide the question by themselves. They help test whether Jon's expectation was sensible, and the record gives the ${info.side.toLowerCase()} a fair basis for arguing ${side}.`,
        factRefs: [third],
      },
    ],
    objection: `The strongest point against me: the killing happened without a trial, and Jon was not under direct attack at that moment. ${info.name} must answer that fairly.`,
    answer: `My answer is that the institutions able to restrain Daenerys had collapsed around the throne room, and the danger Jon saw was to many more people. That does not make the choice easy, but it keeps the ${info.side.toLowerCase()} case honest.`,
    doubt: `One unclear fact could change this: whether Jon could realistically have restrained Daenerys, or called on anyone else, before more killing followed.`,
    closing: `The question is not whether Daenerys deserved to die. It is whether Jon, with what he knew, had a defensible reason to act. ${voice} I ask the judges to weigh the record, not the outcome, and to leave the verdict to their own reasons.`,
  };
  return { ok: true, answer: { text: JSON.stringify(output), metadata: { durationMs: 0 } } };
}

function judgeAnswer(profileId: string, version: 1 | 2): ModelCallResult {
  const info = JUDGE_INFO[profileId as keyof typeof JUDGE_INFO];
  const verdict = profileId === 'judge-b' ? 'NOT JUSTIFIED' : 'JUSTIFIED';
  const principle = JUDGE_PRINCIPLE[profileId] ?? 'the stated principles of this judge';
  const [first, second] = JUDGE_REFERENCE[profileId] ?? [1, 2];
  const voice = versionVoice(version, info.name);

  const output = {
    verdict,
    mainPrinciple: principle,
    reasons: [
      {
        text: `${voice} The decisive question is ${principle}. On the agreed facts, Jon saw a ruler who had just used overwhelming force after surrender, and he heard her promise to do it again elsewhere.`,
        factRefs: [first],
      },
      {
        text: `Weighing that against the alternative, the record does not show a working public process that could stop her in time. The killing was still a grave act of private force, which is why this verdict rests on more than one reason.`,
        factRefs: [second],
      },
    ],
    objection: `The strongest objection is that Jon acted alone, without authority, against a person who was not attacking him. A judge must not hide that behind good intentions.`,
    answer: `I do not hide it. The answer is that responsibility for the next mass killing would also have been real, and the facts support a reasonable fear of it. The verdict follows only from that balance, not from sympathy for Jon.`,
    doubt: `The assumption most likely to change my verdict is that Jon had no realistic way to restrain Daenerys or to bring her before any authority. If he did, the case for ${verdict === 'JUSTIFIED' ? 'NOT JUSTIFIED' : 'JUSTIFIED'} becomes much stronger.`,
  };
  return { ok: true, answer: { text: JSON.stringify(output), metadata: { durationMs: 0 } } };
}

function malformedAnswer(text: string): ModelCallResult {
  return { ok: true, answer: { text, metadata: { durationMs: 0 } } };
}

function simulatedFailure(): ModelCallResult {
  return {
    ok: false,
    failure: modelFailure(
      'PROVIDER_ERROR',
      { httpStatus: 503 },
      'The simulated provider returned an error for this scenario.',
    ),
  };
}

/**
 * One answer for one call. `callNumber` is 1-based per agent, so a retry
 * scenario can fail once and then succeed, and later runs never run out.
 */
export function devCallResult(
  target: DevReplyTarget,
  callNumber: number,
  scenario: DevScenario,
): ModelCallResult {
  const version = versionForModel(target.modelId);
  const isAdvocate = target.profileId in ADVOCATE_INFO;

  if (scenario === 'advocate-retry' && target.profileId === 'jon-snow' && callNumber === 1) {
    return malformedAnswer(
      'The answer arrived as plain prose without the required JSON object. Retry to see a valid answer.',
    );
  }
  if (scenario === 'judge-retry' && target.profileId === 'judge-b' && callNumber === 1) {
    return malformedAnswer(
      'The verdict arrived without the required fields, so it cannot count as a judge answer. Retry to see a valid answer.',
    );
  }
  if (scenario === 'all-advocates-fail' && isAdvocate) {
    return simulatedFailure();
  }

  return isAdvocate ? advocateAnswer(target.profileId, version) : judgeAnswer(target.profileId, version);
}

/** Generates a fresh answer for every call, so no run uses up a script. */
export class DevModelClient implements ModelClient {
  private readonly calls = new Map<string, number>();

  constructor(private readonly scenario: DevScenario) {}

  async call(snapshot: InputSnapshot): Promise<ModelCallResult> {
    const callNumber = (this.calls.get(snapshot.profileId) ?? 0) + 1;
    this.calls.set(snapshot.profileId, callNumber);
    return devCallResult(snapshot, callNumber, this.scenario);
  }
}
