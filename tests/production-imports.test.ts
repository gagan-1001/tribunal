import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(entryPath)));
    } else {
      files.push(entryPath);
    }
  }
  return files;
}

describe('production build inputs', () => {
  it('keep PGlite and the simulated model client out of server/src', async () => {
    const files = await listFiles(path.resolve('server/src'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const content = await readFile(file, 'utf8');
      expect(content, file).not.toMatch(/@electric-sql\/pglite/);
      expect(content, file).not.toMatch(/SimulatedModelClient/);
      expect(content, file).not.toMatch(/model\/simulated/);
    }
  });

  it('keeps the development-only entry points out of the server build', async () => {
    const buildConfig = JSON.parse(
      await readFile(path.resolve('tsconfig.build.json'), 'utf8'),
    ) as { include: string[]; exclude?: string[] };
    expect(buildConfig.include).toEqual(['server/src/**/*.ts']);
    for (const pattern of buildConfig.include) {
      expect(pattern).not.toMatch(/scripts|tests|dev/);
    }
    expect(await readFile(path.resolve('scripts/dev-simulated.ts'), 'utf8')).toContain(
      'SimulatedModelClient',
    );
  });

  it('keeps PGlite a development dependency only', async () => {
    const packageJson = JSON.parse(
      await readFile(path.resolve('package.json'), 'utf8'),
    ) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(packageJson.dependencies?.['@electric-sql/pglite']).toBeUndefined();
    expect(packageJson.devDependencies?.['@electric-sql/pglite']).toBeDefined();
  });
});
