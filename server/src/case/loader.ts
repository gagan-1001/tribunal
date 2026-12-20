import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MODULE_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));

export const CHARGE_SHEET_CASE_FILE = 'charge-sheet.md';

export class CaseAssetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CaseAssetError';
  }
}

export interface LoadCaseOptions {
  readonly caseDirectory?: string;
}

export interface CaseFile {
  readonly relativePath: string;
  readonly content: string;
}

export function resolveCaseDirectory(caseDirectory?: string): string {
  if (caseDirectory !== undefined) {
    return path.resolve(caseDirectory);
  }

  const candidates = [
    path.resolve(MODULE_DIRECTORY, '../case-assets'),
    path.resolve(MODULE_DIRECTORY, '../../../docs/case'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  throw new CaseAssetError('Could not find the case asset directory.');
}

function resolveCaseFilePath(directory: string, relativePath: string): string {
  if (relativePath === '' || path.isAbsolute(relativePath)) {
    throw new CaseAssetError('Case file path must be a non-empty relative path.');
  }

  const resolvedDirectory = path.resolve(directory);
  const resolvedFile = path.resolve(resolvedDirectory, relativePath);
  const relative = path.relative(resolvedDirectory, resolvedFile);
  if (relative === '' || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new CaseAssetError('Case file path must stay inside the case directory.');
  }
  return resolvedFile;
}

export async function loadCaseFile(
  relativePath: string,
  options: LoadCaseOptions = {},
): Promise<string> {
  const directory = resolveCaseDirectory(options.caseDirectory);
  const filePath = resolveCaseFilePath(directory, relativePath);
  try {
    return await readFile(filePath, 'utf8');
  } catch {
    throw new CaseAssetError(`Could not read case file "${relativePath}".`);
  }
}

export async function loadChargeSheetCaseFile(options: LoadCaseOptions = {}): Promise<string> {
  return loadCaseFile(CHARGE_SHEET_CASE_FILE, options);
}

async function listMarkdownFiles(directory: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const relativePath = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      files.push(...(await listMarkdownFiles(path.join(directory, entry.name), relativePath)));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push(relativePath);
    }
  }
  return files.sort();
}

export async function loadAllCaseFiles(
  options: LoadCaseOptions = {},
): Promise<readonly CaseFile[]> {
  const directory = resolveCaseDirectory(options.caseDirectory);
  let relativePaths: string[];
  try {
    relativePaths = await listMarkdownFiles(directory);
  } catch {
    throw new CaseAssetError('Could not read the case asset directory.');
  }

  return Promise.all(
    relativePaths.map(async (relativePath) => ({
      relativePath,
      content: await loadCaseFile(relativePath, { caseDirectory: directory }),
    })),
  );
}
