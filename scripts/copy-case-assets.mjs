import { cpSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(repositoryRoot, 'docs', 'case');
const destination = path.join(repositoryRoot, 'dist', 'server', 'case-assets');

if (!existsSync(source)) {
  console.error('Case asset directory docs/case is missing.');
  process.exit(1);
}

rmSync(destination, { recursive: true, force: true });
cpSync(source, destination, { recursive: true });
console.log('Copied case assets to dist/server/case-assets.');
