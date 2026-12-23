import type { AgentStatus } from '../api/types';
import { STATUS_LABELS } from '../domain';

const STATUS_CLASS: Readonly<Record<AgentStatus, string>> = {
  NOT_STARTED: 'not-started',
  PENDING: 'pending',
  RUNNING: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
};

export function StatusBadge({ status }: { readonly status: AgentStatus }) {
  return (
    <span className={`status-badge status-badge--${STATUS_CLASS[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}

/** The requested model, plus the used one only when the provider reported a different model. */
export function ModelLine({
  requested,
  used,
}: {
  readonly requested: string | null;
  readonly used: string | null;
}) {
  if (requested === null) {
    return <p className="meta">Model: not started</p>;
  }
  return (
    <p className="meta">
      Model requested: <span className="model">{requested}</span>
      {used !== null && used !== requested ? (
        <>
          {' · '}
          Model used: <span className="model">{used}</span>
        </>
      ) : null}
    </p>
  );
}

export function FactRefs({
  refs,
  factCount,
}: {
  readonly refs: readonly number[];
  readonly factCount: number;
}) {
  if (refs.length === 0) return null;
  return (
    <p className="fact-refs">
      Charge-sheet facts:{' '}
      {refs.map((ref, index) => (
        <span key={`${ref}-${index}`}>
          {index > 0 ? ', ' : ''}
          {ref >= 1 && ref <= factCount ? (
            <a href={`#fact-${ref}`}>Fact {ref}</a>
          ) : (
            <span>Fact {ref}</span>
          )}
        </span>
      ))}
    </p>
  );
}
