import { loadCaseFile, type LoadCaseOptions } from '../case/loader.js';

export const ADVOCATE_IDS = [
  'jon-snow',
  'tyrion-lannister',
  'daenerys-targaryen',
  'grey-worm',
] as const;

export type AdvocateId = (typeof ADVOCATE_IDS)[number];

export const JUDGE_IDS = ['judge-a', 'judge-b', 'judge-c'] as const;

export type JudgeId = (typeof JUDGE_IDS)[number];

export type Side = 'Defense' | 'Prosecution';

export const ADVOCATE_INFO: Readonly<
  Record<AdvocateId, { readonly name: string; readonly side: Side; readonly relativePath: string }>
> = Object.freeze({
  'jon-snow': Object.freeze({
    name: 'Jon Snow',
    side: 'Defense',
    relativePath: 'advocates/jon-snow.md',
  }),
  'tyrion-lannister': Object.freeze({
    name: 'Tyrion Lannister',
    side: 'Defense',
    relativePath: 'advocates/tyrion-lannister.md',
  }),
  'daenerys-targaryen': Object.freeze({
    name: 'Daenerys Targaryen',
    side: 'Prosecution',
    relativePath: 'advocates/daenerys-targaryen.md',
  }),
  'grey-worm': Object.freeze({
    name: 'Grey Worm',
    side: 'Prosecution',
    relativePath: 'advocates/grey-worm.md',
  }),
});

export const JUDGE_INFO: Readonly<
  Record<
    JudgeId,
    { readonly name: string; readonly philosophicalBasis: string; readonly relativePath: string }
  >
> = Object.freeze({
  'judge-a': Object.freeze({
    name: 'Judge A — Duty and Right',
    philosophicalBasis: 'Kant',
    relativePath: 'judges/judge-a-duty-and-right.md',
  }),
  'judge-b': Object.freeze({
    name: 'Judge B — Harm and Liberty',
    philosophicalBasis: 'Mill',
    relativePath: 'judges/judge-b-harm-and-liberty.md',
  }),
  'judge-c': Object.freeze({
    name: 'Judge C — Power and Responsibility',
    philosophicalBasis: 'Arendt',
    relativePath: 'judges/judge-c-power-and-responsibility.md',
  }),
});

export interface AdvocateProfile {
  readonly kind: 'advocate';
  readonly id: AdvocateId;
  readonly name: string;
  readonly side: Side;
  readonly relativePath: string;
  readonly content: string;
}

export interface JudgeProfile {
  readonly kind: 'judge';
  readonly id: JudgeId;
  readonly name: string;
  readonly relativePath: string;
  readonly content: string;
}

export interface LoadedProfiles {
  readonly advocates: Readonly<Record<AdvocateId, AdvocateProfile>>;
  readonly judges: Readonly<Record<JudgeId, JudgeProfile>>;
}

export async function loadProfiles(options: LoadCaseOptions = {}): Promise<LoadedProfiles> {
  const advocateEntries = await Promise.all(
    ADVOCATE_IDS.map(async (id): Promise<readonly [AdvocateId, AdvocateProfile]> => {
      const info = ADVOCATE_INFO[id];
      const content = await loadCaseFile(info.relativePath, options);
      return [
        id,
        Object.freeze({
          kind: 'advocate',
          id,
          name: info.name,
          side: info.side,
          relativePath: info.relativePath,
          content,
        }),
      ];
    }),
  );

  const judgeEntries = await Promise.all(
    JUDGE_IDS.map(async (id): Promise<readonly [JudgeId, JudgeProfile]> => {
      const info = JUDGE_INFO[id];
      const content = await loadCaseFile(info.relativePath, options);
      return [
        id,
        Object.freeze({
          kind: 'judge',
          id,
          name: info.name,
          relativePath: info.relativePath,
          content,
        }),
      ];
    }),
  );

  return Object.freeze({
    advocates: Object.freeze(Object.fromEntries(advocateEntries) as Record<AdvocateId, AdvocateProfile>),
    judges: Object.freeze(Object.fromEntries(judgeEntries) as Record<JudgeId, JudgeProfile>),
  });
}
