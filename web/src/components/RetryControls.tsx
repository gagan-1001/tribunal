import type { AgentView } from '../api/types';

export interface RetryState {
  readonly busy: boolean;
  readonly message: string | null;
}

export function RetryControls({
  agent,
  retry,
  onRetry,
}: {
  readonly agent: AgentView;
  readonly retry: RetryState | undefined;
  readonly onRetry: () => void;
}) {
  const latest = agent.attempts[agent.attempts.length - 1];
  if (latest === undefined || latest.status !== 'FAILED') return null;

  return (
    <div className="retry-controls">
      {agent.canRetry ? (
        <button
          type="button"
          onClick={onRetry}
          disabled={retry?.busy ?? false}
          aria-label={`Retry ${agent.name}`}
        >
          {retry?.busy === true ? 'Retrying…' : 'Retry'}
        </button>
      ) : (
        <p className="hint">
          Retry is not available now. It becomes available when no other trial is active and
          today&apos;s model-call limit has room.
        </p>
      )}
      {retry?.message !== null && retry?.message !== undefined && (
        <p className="failure" role="alert">
          {retry.message}
        </p>
      )}
    </div>
  );
}
