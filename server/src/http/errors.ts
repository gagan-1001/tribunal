import type {
  ApiErrorResponse,
  ChargeSheetIssue,
} from '../../../shared/api.js';

export interface ApiErrorExtra {
  readonly issues?: readonly ChargeSheetIssue[];
  readonly runId?: string;
}

/** One safe error body. Messages are written for the user and never include internals. */
export function errorBody(
  code: string,
  message: string,
  extra: ApiErrorExtra = {},
): ApiErrorResponse {
  return {
    error: {
      code,
      message,
      ...(extra.issues === undefined ? {} : { issues: extra.issues }),
      ...(extra.runId === undefined ? {} : { runId: extra.runId }),
    },
  };
}
