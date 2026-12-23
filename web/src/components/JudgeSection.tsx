import type { AgentView } from '../api/types';
import { parseJudgeResult } from '../api/results';
import { isJudgeId, JUDGE_BASIS } from '../domain';
import { EarlierAttempts, FailureBody } from './AttemptHistory';
import { FactRefs, ModelLine, StatusBadge } from './Badges';
import { RetryControls, type RetryState } from './RetryControls';

/**
 * One judge's own record. Both allowed verdicts use the same plain style: the
 * interface never suggests that one verdict is right or better.
 */
export function JudgeSection({
  judge,
  factCount,
  retry,
  onRetry,
}: {
  readonly judge: AgentView;
  readonly factCount: number;
  readonly retry: RetryState | undefined;
  readonly onRetry: () => void;
}) {
  const latest = judge.attempts[judge.attempts.length - 1];
  const result =
    latest !== undefined && latest.status === 'COMPLETED'
      ? parseJudgeResult(latest.result)
      : null;
  const basis = isJudgeId(judge.id) ? JUDGE_BASIS[judge.id] : null;

  return (
    <article
      className="judge-section"
      id={`judge-${judge.id}`}
      data-testid={`judge-section-${judge.id}`}
      aria-labelledby={`judge-heading-${judge.id}`}
    >
      <header className="card-header">
        <div>
          <h3 id={`judge-heading-${judge.id}`}>{judge.name}</h3>
          {basis !== null && <p className="meta">Philosophical basis: {basis}</p>}
        </div>
        <StatusBadge status={judge.status} />
      </header>
      <ModelLine requested={judge.modelRequested} used={judge.modelUsed} />

      {latest === undefined && (
        <p className="state state--empty">
          Not started. Judges begin only after all four advocates have valid results.
        </p>
      )}

      {latest !== undefined && latest.status === 'FAILED' && <FailureBody attempt={latest} />}

      {latest !== undefined && latest.status === 'COMPLETED' && result !== null && (
        <>
          <p className="verdict" data-testid={`verdict-${judge.id}`}>
            {result.verdict}
          </p>
          <section>
            <h4>Main principle</h4>
            <p>{result.mainPrinciple}</p>
          </section>
          <section>
            <h4>Reasons</h4>
            <ol className="argument-points">
              {result.reasons.map((reason, index) => (
                <li key={index}>
                  <p>{reason.text}</p>
                  <FactRefs refs={reason.factRefs} factCount={factCount} />
                </li>
              ))}
            </ol>
          </section>
          <section>
            <h4>Strongest objection and answer</h4>
            <p>{result.objection}</p>
            <p className="answer">{result.answer}</p>
          </section>
          <section>
            <h4>Doubt that could change the verdict</h4>
            <p>{result.doubt}</p>
          </section>
        </>
      )}

      {latest !== undefined && latest.status === 'COMPLETED' && result === null && (
        <p className="failure">
          The saved answer has an unexpected format, so it is not shown as a verdict.
        </p>
      )}

      {latest !== undefined &&
        (latest.status === 'PENDING' || latest.status === 'RUNNING') && (
          <p className="loading" role="status">
            <span className="spinner" aria-hidden="true" />
            {latest.status === 'RUNNING' ? 'Running…' : 'Pending…'}
          </p>
        )}

      <EarlierAttempts attempts={judge.attempts} />
      <RetryControls agent={judge} retry={retry} onRetry={onRetry} />
    </article>
  );
}
