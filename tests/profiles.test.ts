import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CaseAssetError } from '../server/src/case/loader.js';
import {
  ADVOCATE_IDS,
  JUDGE_IDS,
  loadProfiles,
  type AdvocateId,
  type JudgeId,
} from '../server/src/profiles/index.js';

const sourceCaseDirectory = path.resolve('docs/case');
const tempDirectories: string[] = [];

const ADVOCATE_FILES: Readonly<Record<AdvocateId, string>> = {
  'jon-snow': 'advocates/jon-snow.md',
  'tyrion-lannister': 'advocates/tyrion-lannister.md',
  'daenerys-targaryen': 'advocates/daenerys-targaryen.md',
  'grey-worm': 'advocates/grey-worm.md',
};

const JUDGE_FILES: Readonly<Record<JudgeId, string>> = {
  'judge-a': 'judges/judge-a-duty-and-right.md',
  'judge-b': 'judges/judge-b-harm-and-liberty.md',
  'judge-c': 'judges/judge-c-power-and-responsibility.md',
};

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('profile registry and loader', () => {
  it('uses the fixed advocate and judge orders', () => {
    expect(ADVOCATE_IDS).toEqual([
      'jon-snow',
      'tyrion-lannister',
      'daenerys-targaryen',
      'grey-worm',
    ]);
    expect(JUDGE_IDS).toEqual(['judge-a', 'judge-b', 'judge-c']);
  });

  it('loads all seven profile files word for word', async () => {
    const profiles = await loadProfiles();

    for (const id of ADVOCATE_IDS) {
      const profile = profiles.advocates[id];
      const direct = await readFile(path.join(sourceCaseDirectory, ADVOCATE_FILES[id]), 'utf8');
      expect(profile.id).toBe(id);
      expect(profile.kind).toBe('advocate');
      expect(profile.relativePath).toBe(ADVOCATE_FILES[id]);
      expect(profile.content).toBe(direct);
    }

    for (const id of JUDGE_IDS) {
      const profile = profiles.judges[id];
      const direct = await readFile(path.join(sourceCaseDirectory, JUDGE_FILES[id]), 'utf8');
      expect(profile.id).toBe(id);
      expect(profile.kind).toBe('judge');
      expect(profile.relativePath).toBe(JUDGE_FILES[id]);
      expect(profile.content).toBe(direct);
    }
  });

  it('records the correct side and name for every advocate', async () => {
    const { advocates } = await loadProfiles();

    expect(advocates['jon-snow']).toMatchObject({ name: 'Jon Snow', side: 'Defense' });
    expect(advocates['tyrion-lannister']).toMatchObject({
      name: 'Tyrion Lannister',
      side: 'Defense',
    });
    expect(advocates['daenerys-targaryen']).toMatchObject({
      name: 'Daenerys Targaryen',
      side: 'Prosecution',
    });
    expect(advocates['grey-worm']).toMatchObject({ name: 'Grey Worm', side: 'Prosecution' });
  });

  it('records the correct judge names', async () => {
    const { judges } = await loadProfiles();

    expect(judges['judge-a'].name).toBe('Judge A — Duty and Right');
    expect(judges['judge-b'].name).toBe('Judge B — Harm and Liberty');
    expect(judges['judge-c'].name).toBe('Judge C — Power and Responsibility');
  });

  it('can load from an explicit case directory', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tribunal-profiles-'));
    tempDirectories.push(directory);
    await mkdir(path.join(directory, 'advocates'));
    await mkdir(path.join(directory, 'judges'));
    await writeFile(path.join(directory, 'advocates', 'jon-snow.md'), '# Custom\n', 'utf8');
    await writeFile(path.join(directory, 'advocates', 'tyrion-lannister.md'), '# Custom\n', 'utf8');
    await writeFile(path.join(directory, 'advocates', 'daenerys-targaryen.md'), '# Custom\n', 'utf8');
    await writeFile(path.join(directory, 'advocates', 'grey-worm.md'), '# Custom\n', 'utf8');
    await writeFile(path.join(directory, 'judges', 'judge-a-duty-and-right.md'), '# Custom\n', 'utf8');
    await writeFile(path.join(directory, 'judges', 'judge-b-harm-and-liberty.md'), '# Custom\n', 'utf8');
    await writeFile(path.join(directory, 'judges', 'judge-c-power-and-responsibility.md'), '# Custom\n', 'utf8');

    const profiles = await loadProfiles({ caseDirectory: directory });

    expect(profiles.advocates['jon-snow'].content).toBe('# Custom\n');
    expect(profiles.judges['judge-c'].content).toBe('# Custom\n');
  });

  it('rejects a missing profile file', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tribunal-profiles-'));
    tempDirectories.push(directory);

    await expect(loadProfiles({ caseDirectory: directory })).rejects.toBeInstanceOf(CaseAssetError);
  });
});
