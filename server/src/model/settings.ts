/**
 * Model configuration kept in one place so the endpoint and generation
 * settings are documented rather than scattered through the application.
 */
export const OPENROUTER_API_BASE_URL = 'https://openrouter.ai/api/v1';

export const OPENROUTER_CHAT_COMPLETIONS_URL = `${OPENROUTER_API_BASE_URL}/chat/completions`;

/**
 * Generation settings sent with every model call.
 *
 * - `temperature: 0` keeps the tribunal as reproducible as the provider allows:
 *   the agents weigh one fixed record and should not answer differently on a
 *   retry of the same snapshot. It does not replace the strict output checks.
 * - `max_tokens: 16000` caps one answer and includes the model's reasoning
 *   tokens, not just the visible reply. It limits the cost of a runaway answer;
 *   an answer cut off by this limit arrives with finish reason `length` and is
 *   recorded as a failure, never as a completed result.
 */
export const MODEL_GENERATION_SETTINGS: Readonly<Record<string, unknown>> = Object.freeze({
  temperature: 0,
  max_tokens: 16_000,
});
