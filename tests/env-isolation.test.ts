import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const tempDirectories: string[] = [];
const require = createRequire(import.meta.url);
const tsxLoader = pathToFileURL(require.resolve('tsx')).href;
const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

function runNode(
  args: readonly string[],
  options: { cwd: string; env: NodeJS.ProcessEnv },
): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...args], {
      cwd: options.cwd,
      env: options.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.on('error', reject);
    child.on('exit', (code) => resolve({ code, output }));
  });
}

describe('test environment isolation', () => {
  it('runs the PGlite storage path with a decoy .env and unreachable DATABASE_URL ignored', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tribunal-env-isolation-'));
    tempDirectories.push(directory);
    const dotenvPassword = 'dotenv-sentinel-password-6b2f';
    const envPassword = 'env-sentinel-password-9d4c';
    const dotenvUrl = `postgres://user:${dotenvPassword}@127.0.0.1:1/never-dotenv`;
    const envUrl = `postgres://user:${envPassword}@127.0.0.1:1/never-env`;
    await writeFile(path.join(directory, '.env'), `DATABASE_URL=${dotenvUrl}\n`);

    const databaseModule = pathToFileURL(
      path.join(projectRoot, 'tests', 'helpers', 'database.ts'),
    ).href;
    const caseModule = pathToFileURL(
      path.join(projectRoot, 'server', 'src', 'case', 'trb-js-001.ts'),
    ).href;
    const chargeSheetsModule = pathToFileURL(
      path.join(projectRoot, 'server', 'src', 'storage', 'repositories', 'charge-sheets.ts'),
    ).href;
    const probe = path.join(directory, 'probe.ts');
    await writeFile(
      probe,
      `import { createTestDatabase } from ${JSON.stringify(databaseModule)};
import { TRB_JS_001_CHARGE_SHEET } from ${JSON.stringify(caseModule)};
import { saveChargeSheet } from ${JSON.stringify(chargeSheetsModule)};
async function main() {
  const db = await createTestDatabase();
  const saved = await saveChargeSheet(db, TRB_JS_001_CHARGE_SHEET);
  console.log('STORAGE_PROBE_OK ' + saved.caseId);
  await db.close();
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'probe failed');
  process.exitCode = 1;
});
`,
    );

    const environment: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: envUrl };
    delete environment.CI;
    delete environment.GITHUB_ACTIONS;
    delete environment.TEST_DATABASE_URL;

    const result = await runNode(['--import', tsxLoader, probe], {
      cwd: directory,
      env: environment,
    });

    expect(result.code, result.output).toBe(0);
    expect(result.output).toContain('STORAGE_PROBE_OK TRB-JS-001');
    expect(result.output).not.toContain(dotenvPassword);
    expect(result.output).not.toContain(envPassword);
    expect(result.output).not.toContain(dotenvUrl);
    expect(result.output).not.toContain(envUrl);
  }, 30_000);

  it('does not load .env in Vite or Vitest configuration', async () => {
    const viteConfig = await readFile(path.join(projectRoot, 'vite.config.ts'), 'utf8');
    const vitestConfig = await readFile(path.join(projectRoot, 'vitest.config.ts'), 'utf8');
    expect(viteConfig).toContain('envDir: false');
    expect(vitestConfig).toContain('envDir: false');
  });

  it('does not read .env or DATABASE_URL in the PGlite test helper or storage tests', async () => {
    const testsDirectory = path.join(projectRoot, 'tests');
    const entries = await readdir(testsDirectory);
    const files = [
      path.join('helpers', 'database.ts'),
      ...entries
        .filter(
          (name) =>
            name.startsWith('storage-') &&
            name.endsWith('.test.ts') &&
            !name.includes('parallel'),
        )
        .map((name) => name),
    ];
    expect(files.length).toBeGreaterThan(1);
    for (const file of files) {
      const content = await readFile(path.join(testsDirectory, file), 'utf8');
      expect(content, `${file} must not use dotenv`).not.toMatch(/from ['"]dotenv['"]/);
      expect(content, `${file} must not read process.env`).not.toMatch(/process\.env/);
      expect(content, `${file} must not read DATABASE_URL`).not.toMatch(
        /(^|[^A-Za-z0-9_])DATABASE_URL/,
      );
    }
  });
});
