import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const apiPort = process.env.PORT?.trim() || '3000';

export default defineConfig({
  root: path.resolve(projectRoot, 'web'),
  envDir: false,
  plugins: [react()],
  build: {
    outDir: path.resolve(projectRoot, 'dist/web'),
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/api': `http://127.0.0.1:${apiPort}`,
    },
  },
});
