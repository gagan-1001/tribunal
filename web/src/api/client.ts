// Typed browser client for the Tribunal HTTP API. It only sends user actions
// and reads state; it never decides which agent runs.
import type {
  ApiErrorBody,
  ApiErrorResponse,
  CaseInfo,
  RetryAccepted,
  RunSummaryView,
  RunView,
  StartRunAccepted,
  StartRunRequest,
} from '../../../shared/api.js';

export interface RunListResponse {
  readonly runs: readonly RunSummaryView[];
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiErrorBody,
  ) {
    super(body.message);
    this.name = 'ApiError';
  }

  get code(): string {
    return this.body.code;
  }

  get issues(): NonNullable<ApiErrorBody['issues']> {
    return this.body.issues ?? [];
  }

  get runId(): string | null {
    return this.body.runId ?? null;
  }
}

function isApiErrorResponse(value: unknown): value is ApiErrorResponse {
  if (typeof value !== 'object' || value === null) return false;
  const error = (value as { error?: unknown }).error;
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { code?: unknown }).code === 'string' &&
    typeof (error as { message?: unknown }).message === 'string'
  );
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) {
    let body: ApiErrorBody = {
      code: 'HTTP_ERROR',
      message: `The request failed (HTTP ${response.status}).`,
    };
    try {
      const parsed: unknown = await response.json();
      if (isApiErrorResponse(parsed)) body = parsed.error;
    } catch {
      // Keep the generic message when the body is not JSON.
    }
    throw new ApiError(response.status, body);
  }
  return (await response.json()) as T;
}

export function describeApiError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof TypeError) {
    return 'The server could not be reached. Check your connection and try again.';
  }
  return 'Something unexpected went wrong. Please try again.';
}

export function getCaseInfo(signal?: AbortSignal): Promise<CaseInfo> {
  return request<CaseInfo>('/api/case', signal === undefined ? {} : { signal });
}

export function listRuns(signal?: AbortSignal): Promise<RunListResponse> {
  return request<RunListResponse>('/api/runs', signal === undefined ? {} : { signal });
}

export function getRun(runId: string, signal?: AbortSignal): Promise<RunView> {
  return request<RunView>(
    `/api/runs/${encodeURIComponent(runId)}`,
    signal === undefined ? {} : { signal },
  );
}

export function startRun(input: StartRunRequest): Promise<StartRunAccepted> {
  return request<StartRunAccepted>('/api/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function retryAttempt(attemptId: string): Promise<RetryAccepted> {
  return request<RetryAccepted>(
    `/api/attempts/${encodeURIComponent(attemptId)}/retry`,
    { method: 'POST' },
  );
}
