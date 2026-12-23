import fs from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import type { AppConfig } from './config.js';
import { registerApiRoutes } from './http/api.js';
import { errorBody } from './http/errors.js';
import type { HttpWorkflow } from './http/types.js';
import type { Database } from './storage/database.js';

/** One MiB is generous for a charge sheet and refuses runaway bodies early. */
export const DEFAULT_BODY_LIMIT = 1_048_576;

export interface CreateAppOptions {
  config: AppConfig;
  workflow: HttpWorkflow;
  database: Database;
  webRoot?: string;
  /** Receives safe log lines only; never request bodies, secrets or error details. */
  log?: (message: string) => void;
}

function isApiPath(url: string): boolean {
  return url === '/api' || url.startsWith('/api/');
}

function pathnameOf(url: string): string {
  const end = url.search(/[?#]/);
  return end === -1 ? url : url.slice(0, end);
}

function hasFileExtension(pathname: string): boolean {
  const base = pathname.slice(pathname.lastIndexOf('/') + 1);
  return base.includes('.');
}

export async function createApp(options: CreateAppOptions): Promise<FastifyInstance> {
  const { config, workflow, database, webRoot } = options;
  const log = options.log ?? ((message: string) => console.error(message));

  const app = Fastify({ logger: false, bodyLimit: DEFAULT_BODY_LIMIT });
  // The API only reads JSON; a text body must be refused, not guessed at.
  app.removeContentTypeParser('text/plain');

  // API responses are live state and must never be cached. Static assets keep
  // their normal caching because they are not under /api.
  app.addHook('onSend', async (request, reply, payload) => {
    if (isApiPath(request.url)) {
      reply.header('cache-control', 'no-store');
    }
    return payload;
  });

  await registerApiRoutes(app, {
    workflow,
    database,
    dailyModelCallLimit: config.dailyModelCallLimit,
    versionOneModel: config.openRouterModel,
  });

  let servesWeb = false;
  if (webRoot !== undefined && fs.existsSync(path.join(webRoot, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: webRoot,
      prefix: '/',
    });
    servesWeb = true;
  }

  app.setNotFoundHandler((request, reply) => {
    const pathname = pathnameOf(request.url);
    if (isApiPath(pathname)) {
      return reply
        .code(404)
        .send(errorBody('NOT_FOUND', 'The API path was not found.'));
    }
    // A page reload of a client-side route has no file extension and must get
    // the app shell, while a missing asset stays a 404.
    if (
      servesWeb &&
      (request.method === 'GET' || request.method === 'HEAD') &&
      !hasFileExtension(pathname)
    ) {
      return reply.sendFile('index.html');
    }
    return reply.code(404).type('text/plain; charset=utf-8').send('Not found');
  });

  app.setErrorHandler((error, request, reply) => {
    const code = (error as { code?: unknown }).code;
    if (code === 'FST_ERR_CTP_INVALID_JSON_BODY') {
      return reply
        .code(400)
        .send(errorBody('INVALID_JSON', 'The request body is not valid JSON.'));
    }
    if (code === 'FST_ERR_CTP_EMPTY_JSON_BODY') {
      return reply
        .code(400)
        .send(errorBody('EMPTY_JSON_BODY', 'The request body is empty.'));
    }
    if (code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE') {
      return reply.code(415).send(
        errorBody(
          'UNSUPPORTED_CONTENT_TYPE',
          'Send the request body as JSON with content type application/json.',
        ),
      );
    }
    if (code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      return reply
        .code(413)
        .send(errorBody('BODY_TOO_LARGE', 'The request body is too large.'));
    }

    const statusCode = (error as { statusCode?: number }).statusCode;
    if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500) {
      return reply
        .code(statusCode)
        .send(errorBody('BAD_REQUEST', 'The request could not be processed.'));
    }

    // Safe log line: the route pattern only, never the error, the body or a value.
    const route = request.routeOptions?.url ?? 'an unknown route';
    log(`Unexpected error while handling ${request.method} ${route}.`);
    return reply
      .code(500)
      .send(errorBody('INTERNAL_ERROR', 'Something went wrong on the server.'));
  });

  return app;
}
