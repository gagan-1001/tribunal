import type { AgentView } from '../api/types';
import { parseAdvocateResult, type AdvocateResultView } from '../api/results';
import { ADVOCATE_SIDES, isJudgeId } from '../domain';
import { EarlierAttempts, FailureBody } from './AttemptHistory';
import { FactRefs, ModelLine, StatusBadge } from './Badges';
import { RetryControls, type RetryState } from './RetryControls';

function Argument({ result, factCount }: { readonly result: AdvocateResultView; readonly factCount: number }) {
  return (
    <div className="argument">
      <section>
        <h4>Position</h4>
        <p>{result.position}</p>
      </section>
      <section>
        <h4>Argument</h4>
        <ol className="argument-points">
          {result.points.map((point, index) => (
            <li key={index}>
              <p>{point.text}</p>
              <FactRefs refs={point.factRefs} factCount={factCount} />
            </li>
          ))}
        </ol>
      </section>
      <section>
        <h4>Strongest point against and answer</h4>
        <p>{result.objection}</p>
        <p className="answer">{result.answer}</p>
      </section>
      <section>
        <h4>Doubt</h4>
        <p>{result.doubt}</p>
      </section>
      <section>
        <h4>Closing</h4>
        <p>{result.closing}</p>
      </section>
    </div>
  );
}

export function AdvocateCard({
  agent,
  factCount,
  retry,
  onRetry,
}: {
  readonly agent: AgentView;
  readonly factCount: number;
  readonly retry: RetryState | undefined;
  readonly onRetry: () => void;
}) {
  const latest = agent.attempts[agent.attempts.length - 1];
  const result =
    latest !== undefined && latest.status === 'COMPLETED'
      ? parseAdvocateResult(latest.result)
      : null;
  const side = isJudgeId(agent.id) ? null : ADVOCATE_SIDES[agent.id];

  return (
    <article
      className="card advocate-card"
      id={`advocate-${agent.id}`}
      data-testid={`advocate-card-${agent.id}`}
      aria-labelledby={`advocate-heading-${agent.id}`}
    >
      <header className="card-header">
        <div>
          <h3 id={`advocate-heading-${agent.id}`}>{agent.name}</h3>
          {side !== null && <p className="meta">Side: {side}</p>}
        </div>
        <StatusBadge status={agent.status} />
      </header>
      <ModelLine requested={agent.modelRequested} used={agent.modelUsed} />

      {latest === undefined && (
        <p className="state state--empty">
          Not started. The trial runs this advocate automatically once it begins.
        </p>
      )}

      {latest !== undefined && latest.status === 'FAILED' && <FailureBody attempt={latest} />}

      {latest !== undefined && latest.status === 'COMPLETED' && result !== null && (
        <Argument result={result} factCount={factCount} />
      )}

      {latest !== undefined && latest.status === 'COMPLETED' && result === null && (
        <p className="failure">
          The saved answer has an unexpected format, so it is not shown as an argument.
        </p>
      )}

      {latest !== undefined &&
        (latest.status === 'PENDING' || latest.status === 'RUNNING') && (
          <p className="loading" role="status">
            <span className="spinner" aria-hidden="true" />
            {latest.status === 'RUNNING' ? 'Running…' : 'Pending…'}
          </p>
        )}

      <EarlierAttempts attempts={agent.attempts} />
      <RetryControls agent={agent} retry={retry} onRetry={onRetry} />
    </article>
  );
}
