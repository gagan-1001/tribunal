import type { AttemptView } from '../api/types';
import { formatDateTime, STATUS_LABELS } from '../domain';

export function FailureBody({ attempt }: { readonly attempt: AttemptView }) {
  // The stored message is shown unchanged apart from a leading "Failed:",
  // which the label below already says once.
  const stored =
    attempt.failureSummary ?? 'No failure message was stored for this attempt.';
  const summary = stored.replace(/^failed:\s*/iu, '');
  return (
    <div className="failure">
      <p className="failure-message">
        <strong>Failed:</strong> {summary}
      </p>
      {attempt.brokenRules.length > 0 && (
        <>
          <p className="failure-label">Rules the answer broke:</p>
          <ul className="failure-rules">
            {attempt.brokenRules.map((rule, index) => (
              <li key={`${rule}-${index}`}>{rule}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/**
 * Every attempt before the latest one, so a retry never hides an earlier
 * failure. The latest attempt is shown in full in the card above.
 */
export function EarlierAttempts({ attempts }: { readonly attempts: readonly AttemptView[] }) {
  const earlier = attempts.slice(0, -1);
  if (earlier.length === 0) return null;
  return (
    <section className="attempt-history" aria-label="Earlier attempts">
      <h4>Earlier attempts</h4>
      <ol>
        {earlier.map((attempt) => (
          <li key={attempt.id}>
            <p className="meta">
              Attempt {attempt.attemptNumber}: {STATUS_LABELS[attempt.status]} ·{' '}
              {attempt.finishedAt !== null
                ? formatDateTime(attempt.finishedAt)
                : formatDateTime(attempt.createdAt)}
            </p>
            {attempt.status === 'FAILED' && <FailureBody attempt={attempt} />}
          </li>
        ))}
      </ol>
    </section>
  );
}
