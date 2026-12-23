import type { FastifyInstance, FastifyReply } from 'fastify';
import { getAttempt, listAttemptsForRun } from '../storage/repositories/attempts.js';
import { getChargeSheet } from '../storage/repositories/charge-sheets.js';
import { getTodayModelCallUsage } from '../storage/repositories/model-call-usage.js';
import {
  getActiveRunId,
  getRun,
  listRecentRuns,
} from '../storage/repositories/runs.js';
import { ATTEMPT_NOT_FOUND_MESSAGE } from '../storage/types.js';
import { buildCaseInfo } from './case-info.js';
import { errorBody } from './errors.js';
import type { ApiOptions } from './types.js';
import {
  toAttemptAudit,
  toAttemptView,
  toRunSummaryView,
  toRunView,
} from './views.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

function runNotFound(reply: FastifyReply) {
  return reply.code(404).send(errorBody('NOT_FOUND', 'The run was not found.'));
}

function attemptNotFound(reply: FastifyReply) {
  return reply
    .code(404)
    .send(errorBody('ATTEMPT_NOT_FOUND', ATTEMPT_NOT_FOUND_MESSAGE));
}

export async function registerApiRoutes(
  app: FastifyInstance,
  options: ApiOptions,
): Promise<void> {
  app.get('/api/health', async () => ({ status: 'ok' }));

  app.get('/api/case', async () => buildCaseInfo(options.versionOneModel));

  app.post('/api/runs', async (request, reply) => {
    const outcome = await options.workflow.startRun(request.body);
    if (!outcome.ok) {
      switch (outcome.code) {
        case 'INVALID_VERSION':
          return reply.code(400).send(
            errorBody('INVALID_VERSION', 'The run request has an invalid version.', {
              issues: outcome.errors,
            }),
          );
        case 'INVALID_CHARGE_SHEET':
          return reply.code(400).send(
            errorBody('INVALID_CHARGE_SHEET', 'The charge sheet has invalid fields.', {
              issues: outcome.errors,
            }),
          );
        case 'DAILY_LIMIT':
          return reply.code(429).send(errorBody('DAILY_LIMIT', outcome.message));
        case 'ACTIVE_RUN': {
          const runId = await getActiveRunId(options.database);
          return reply
            .code(409)
            .send(
              errorBody(
                'ACTIVE_RUN',
                outcome.message,
                runId === null ? {} : { runId },
              ),
            );
        }
      }
    }
    return reply.code(202).send({ runId: outcome.run.id });
  });

  app.get<{ Params: { id: string } }>('/api/runs/:id', async (request, reply) => {
    const { id } = request.params;
    if (!isUuid(id)) {
      return runNotFound(reply);
    }
    const run = await getRun(options.database, id);
    if (run === null) {
      return runNotFound(reply);
    }
    const chargeSheet = await getChargeSheet(options.database, run.chargeSheetId);
    if (chargeSheet === null) {
      throw new Error('The run references a charge sheet that no longer exists.');
    }
    const attempts = await listAttemptsForRun(options.database, run.id);
    const activeRunId = await getActiveRunId(options.database);
    const usage = await getTodayModelCallUsage(options.database);
    return toRunView({
      run,
      chargeSheet,
      attempts,
      activeRunId,
      quotaExhausted: usage.calls >= options.dailyModelCallLimit,
    });
  });

  app.get('/api/runs', async () => {
    const runs = await listRecentRuns(options.database, 20);
    return { runs: runs.map(toRunSummaryView) };
  });

  app.post<{ Params: { id: string } }>(
    '/api/attempts/:id/retry',
    async (request, reply) => {
      const { id } = request.params;
      if (!isUuid(id)) {
        return attemptNotFound(reply);
      }
      const outcome = await options.workflow.retryAttempt(id);
      if (!outcome.ok) {
        switch (outcome.code) {
          case 'ATTEMPT_NOT_FOUND':
            return attemptNotFound(reply);
          case 'ACTIVE_RUN':
          case 'ATTEMPT_NOT_FAILED':
          case 'ATTEMPT_NOT_LATEST':
            return reply.code(409).send(errorBody(outcome.code, outcome.message));
          case 'DAILY_LIMIT':
            return reply.code(429).send(errorBody('DAILY_LIMIT', outcome.message));
        }
      }
      return reply.code(202).send({ attempt: toAttemptView(outcome.attempt) });
    },
  );

  app.get<{ Params: { id: string } }>('/api/attempts/:id', async (request, reply) => {
    const { id } = request.params;
    if (!isUuid(id)) {
      return attemptNotFound(reply);
    }
    const attempt = await getAttempt(options.database, id);
    if (attempt === null) {
      return attemptNotFound(reply);
    }
    return toAttemptAudit(attempt);
  });
}
