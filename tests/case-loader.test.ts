import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CaseAssetError,
  loadAllCaseFiles,
  loadCaseFile,
  loadChargeSheetCaseFile,
  resolveCaseDirectory,
} from '../server/src/case/loader.js';

const sourceCaseDirectory = path.resolve('docs/case');
const tempDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

async function listSourceCaseFiles(directory: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const relativePath = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      files.push(...(await listSourceCaseFiles(path.join(directory, entry.name), relativePath)));
    } else if (entry.isFile()) {
      files.push(relativePath);
    }
  }
  return files.sort();
}

describe('case file loader', () => {
  it('resolves docs/case when running from source in development and tests', () => {
    expect(resolveCaseDirectory()).toBe(sourceCaseDirectory);
  });

  it('loads the charge sheet file verbatim', async () => {
    const loaded = await loadChargeSheetCaseFile();
    const direct = await readFile(path.join(sourceCaseDirectory, 'charge-sheet.md'), 'utf8');

    expect(loaded).toBe(direct);
  });

  it('loads every file in docs/case verbatim', async () => {
    const files = await loadAllCaseFiles();
    const expectedPaths = await listSourceCaseFiles(sourceCaseDirectory);

    expect(files.map((file) => file.relativePath)).toEqual(expectedPaths);
    for (const file of files) {
      const direct = await readFile(path.join(sourceCaseDirectory, file.relativePath), 'utf8');
      expect(file.content, file.relativePath).toBe(direct);
    }
  });

  it('can load from an explicit case directory', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tribunal-case-'));
    tempDirectories.push(directory);
    await writeFile(path.join(directory, 'charge-sheet.md'), '# Custom case\n', 'utf8');

    await expect(loadCaseFile('charge-sheet.md', { caseDirectory: directory })).resolves.toBe(
      '# Custom case\n',
    );
    await expect(loadAllCaseFiles({ caseDirectory: directory })).resolves.toEqual([
      { relativePath: 'charge-sheet.md', content: '# Custom case\n' },
    ]);
  });

  it('rejects paths that leave the case directory', async () => {
    await expect(loadCaseFile('../charge-sheet.md')).rejects.toBeInstanceOf(CaseAssetError);
    await expect(loadCaseFile(path.resolve('docs/case/charge-sheet.md'))).rejects.toBeInstanceOf(
      CaseAssetError,
    );
    await expect(loadCaseFile('')).rejects.toBeInstanceOf(CaseAssetError);
  });

  it('reports a missing case file without leaking file contents', async () => {
    await expect(loadCaseFile('missing.md')).rejects.toBeInstanceOf(CaseAssetError);
  });
});
