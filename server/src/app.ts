import fs from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import type { AppConfig } from './config.js';

export interface CreateAppOptions {
  config: AppConfig;
  webRoot?: string;
}

export async function createApp({ config, webRoot }: CreateAppOptions): Promise<FastifyInstance> {
  void config;

  const app = Fastify({ logger: false });

  app.get('/api/health', async () => ({ status: 'ok' }));

  if (webRoot !== undefined && fs.existsSync(path.join(webRoot, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: webRoot,
      prefix: '/',
    });
  }

  return app;
}
