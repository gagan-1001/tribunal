// Remove stale server output before a build so an old file (for example a
// development-only module) can never survive into the production build.
import { rmSync } from 'node:fs';

rmSync('dist/server', { recursive: true, force: true });
