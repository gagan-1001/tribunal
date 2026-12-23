/* Shared fixtures and fetch mocking for the web component tests. */
import { render, type RenderResult } from '@testing-library/react';
import { vi } from 'vitest';
import type {
  AgentId,
  AgentStage,
  AgentView,
  AttemptView,
  CaseInfo,
  ChargeSheet,
  ParticipantModelInfo,
  RunSummaryView,
  RunView,
  StoredChargeSheetView,
  TribunalVersion,
} from '../../../shared/api.js';
import { App } from '../App';

export const NOW = '2026-12-23T10:00:00.000Z';

export const RUN_ID = '11111111-1111-4111-8111-111111111111';
export const OTHER_RUN_ID = '22222222-2222-4222-8222-222222222222';
export const CHARGE_SHEET_ID = '44444444-4444-4444-8444-444444444444';

export const PUBLIC_NOTICE =
  'Do not enter personal or confidential information. Runs are public and text is sent to an external model provider.';

export const AGENT_IDS = [
  'jon-snow',
  'tyrion-lannister',
  'daenerys-targaryen',
  'grey-worm',
  'judge-a',
  'judge-b',
  'judge-c',
] as const satisfies readonly AgentId[];

export const AGENT_INFO: Readonly<Record<AgentId, { name: string; stage: AgentStage }>> = {
  'jon-snow': { name: 'Jon Snow', stage: 'ADVOCATE' },
  'tyrion-lannister': { name: 'Tyrion Lannister', stage: 'ADVOCATE' },
  'daenerys-targaryen': { name: 'Daenerys Targaryen', stage: 'ADVOCATE' },
  'grey-worm': { name: 'Grey Worm', stage: 'ADVOCATE' },
  'judge-a': { name: 'Judge A — Duty and Right', stage: 'JUDGE' },
  'judge-b': { name: 'Judge B — Harm and Liberty', stage: 'JUDGE' },
  'judge-c': { name: 'Judge C — Power and Responsibility', stage: 'JUDGE' },
};

const VERSION_TWO_MODELS: Readonly<Record<AgentId, string>> = {
  'jon-snow': 'z-ai/glm-5.3',
  'tyrion-lannister': 'google/gemini-3.1-flash-lite',
  'daenerys-targaryen': 'mistralai/mistral-large-2512',
  'grey-worm': 'openai/gpt-oss-120b',
  'judge-a': 'deepseek/deepseek-v4-pro',
  'judge-b': 'qwen/qwen3.7-plus',
  'judge-c': 'minimax/minimax-m3',
};

function participants(version: TribunalVersion): ParticipantModelInfo[] {
  return AGENT_IDS.map((id) => ({
    id,
    name: AGENT_INFO[id].name,
    stage: AGENT_INFO[id].stage,
    model: version === 1 ? 'z-ai/glm-5.3' : VERSION_TWO_MODELS[id],
  }));
}

export function makeChargeSheet(overrides: Partial<ChargeSheet> = {}): ChargeSheet {
  return {
    caseId: 'TRB-JS-001',
    title: 'The killing of Daenerys Targaryen',
    source: 'HBO television series, up to Season 8, Episode 6',
    defendant: 'Jon Snow',
    affectedParty: 'Daenerys Targaryen',
    act: 'Jon Snow killed Daenerys Targaryen in the throne room.',
    question:
      'Was Jon Snow justified in killing Daenerys Targaryen on purpose? Judge this by what he knew at that moment, and by what he could sensibly expect to happen next.',
    allowedVerdicts: ['JUSTIFIED', 'NOT JUSTIFIED'],
    judgmentType: 'Moral judgment of one decision as it looked at the time.',
    agreedFacts: [
      'Daenerys had just won the city by force.',
      'Jon saw the destruction and the dead civilians.',
      'Daenerys promised to do the same elsewhere.',
    ],
    openQuestions: ['Could Jon have restrained Daenerys instead?'],
    noteToJudges: 'Judge the decision, not the person, and do not use hindsight.',
    evidenceRules: ['Use only the agreed facts and the HBO series.'],
    exclusions: ['Novels, interviews, fan theories and modern criminal law.'],
    ...overrides,
  };
}

export function makeCaseInfo(overrides: Partial<CaseInfo> = {}): CaseInfo {
  return {
    chargeSheet: makeChargeSheet(),
    limits: {
      text: {
        caseId: 64,
        title: 200,
        source: 300,
        defendant: 150,
        affectedParty: 150,
        act: 2000,
        question: 1000,
        judgmentType: 1000,
        noteToJudges: 2000,
      },
      lists: {
        agreedFacts: { minItems: 1, maxItems: 20, maxItemLength: 1000 },
        openQuestions: { minItems: 1, maxItems: 20, maxItemLength: 1000 },
        evidenceRules: { minItems: 1, maxItems: 15, maxItemLength: 1000 },
        exclusions: { minItems: 1, maxItems: 15, maxItemLength: 1000 },
      },
    },
    notice: PUBLIC_NOTICE,
    advocates: [
      { id: 'jon-snow', name: 'Jon Snow', side: 'Defense' },
      { id: 'tyrion-lannister', name: 'Tyrion Lannister', side: 'Defense' },
      { id: 'daenerys-targaryen', name: 'Daenerys Targaryen', side: 'Prosecution' },
      { id: 'grey-worm', name: 'Grey Worm', side: 'Prosecution' },
    ],
    judges: [
      { id: 'judge-a', name: 'Judge A — Duty and Right', philosophicalBasis: 'Kant' },
      { id: 'judge-b', name: 'Judge B — Harm and Liberty', philosophicalBasis: 'Mill' },
      { id: 'judge-c', name: 'Judge C — Power and Responsibility', philosophicalBasis: 'Arendt' },
    ],
    versions: [
      {
        version: 1,
        description:
          'One model plays all seven participants: the four advocates and the three judges.',
        participants: participants(1),
      },
      {
        version: 2,
        description: 'Each of the seven participants is played by a different model.',
        participants: participants(2),
      },
    ],
    ...overrides,
  };
}

export function makeStoredChargeSheet(
  overrides: Partial<StoredChargeSheetView> = {},
): StoredChargeSheetView {
  return { ...makeChargeSheet(), id: CHARGE_SHEET_ID, createdAt: NOW, ...overrides };
}

export function makeAttempt(overrides: Partial<AttemptView> = {}): AttemptView {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    attemptNumber: 1,
    status: 'COMPLETED',
    retryOfAttemptId: null,
    createdAt: NOW,
    startedAt: NOW,
    providerCallStartedAt: NOW,
    finishedAt: NOW,
    failureCode: null,
    failureSummary: null,
    brokenRules: [],
    modelRequested: 'z-ai/glm-5.3',
    modelUsed: null,
    result: null,
    ...overrides,
  };
}

export function makeAgent(id: AgentId, overrides: Partial<AgentView> = {}): AgentView {
  const info = AGENT_INFO[id];
  return {
    id,
    name: info.name,
    stage: info.stage,
    status: 'NOT_STARTED',
    canRetry: false,
    modelRequested: null,
    modelUsed: null,
    attempts: [],
    ...overrides,
  };
}

export function makeRun(overrides: Partial<RunView> = {}): RunView {
  return {
    id: RUN_ID,
    version: 1,
    stage: 'ADVOCATE',
    active: false,
    createdAt: NOW,
    startedAt: NOW,
    completedAt: null,
    chargeSheet: makeStoredChargeSheet(),
    agents: AGENT_IDS.map((id) => makeAgent(id)),
    ...overrides,
  };
}

export function makeAdvocateResult(label = 'Advocate'): Record<string, unknown> {
  return {
    position: `${label}: the killing was justified because the danger was immediate and no authority could stop it.`,
    points: [
      { text: `${label} first point.`, factRefs: [1] },
      { text: `${label} second point.`, factRefs: [2] },
      { text: `${label} third point.`, factRefs: [3] },
    ],
    objection: `${label} strongest objection: Jon acted without a trial.`,
    answer: `${label} answer: there was no working process left to restrain her.`,
    doubt: `${label} doubt: whether Jon could have restrained Daenerys instead.`,
    closing: `${label} closing: judge the decision Jon had to make, not the outcome.`,
  };
}

export function makeJudgeResult(
  verdict: 'JUSTIFIED' | 'NOT JUSTIFIED' = 'JUSTIFIED',
  label = 'Judge',
): Record<string, unknown> {
  return {
    verdict,
    mainPrinciple: `${label} principle: equal respect for persons and the rule behind the action.`,
    reasons: [
      { text: `${label} first reason.`, factRefs: [1] },
      { text: `${label} second reason.`, factRefs: [2] },
    ],
    objection: `${label} strongest objection: the killing was private force.`,
    answer: `${label} answer: the authority that could judge her had collapsed.`,
    doubt: `${label} doubt: whether a peaceful alternative was really available.`,
  };
}

export function makeCompletedRun(overrides: Partial<RunView> = {}): RunView {
  const agents = AGENT_IDS.map((id, index) => {
    const info = AGENT_INFO[id];
    const result =
      info.stage === 'ADVOCATE'
        ? makeAdvocateResult(info.name)
        : makeJudgeResult(index % 2 === 0 ? 'JUSTIFIED' : 'NOT JUSTIFIED', info.name);
    return makeAgent(id, {
      status: 'COMPLETED',
      attempts: [
        makeAttempt({ id: `${id}-attempt-1`, status: 'COMPLETED', result }),
      ],
      modelRequested: 'z-ai/glm-5.3',
      modelUsed: 'z-ai/glm-5.3',
    });
  });
  return makeRun({ stage: 'COMPLETED', active: false, completedAt: NOW, agents, ...overrides });
}

export function makeRunSummary(overrides: Partial<RunSummaryView> = {}): RunSummaryView {
  return {
    id: RUN_ID,
    version: 1,
    title: 'The killing of Daenerys Targaryen',
    stage: 'COMPLETED',
    active: false,
    createdAt: NOW,
    startedAt: NOW,
    completedAt: NOW,
    ...overrides,
  };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

export type FetchHandler = (url: string, init: RequestInit) => Promise<Response> | Response;

export function installFetch(handler: FetchHandler) {
  const mock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
      handler(String(input), init ?? {}),
  );
  vi.stubGlobal('fetch', mock);
  return mock;
}

export interface RenderOptions {
  pollIntervalMs?: number;
  slowAfterMs?: number;
}

export function renderAt(path: string, options: RenderOptions = {}): RenderResult {
  window.history.pushState({}, '', path);
  return render(
    <App pollIntervalMs={options.pollIntervalMs} slowAfterMs={options.slowAfterMs} />,
  );
}
