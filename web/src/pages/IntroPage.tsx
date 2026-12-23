import { getCaseInfo, listRuns } from '../api/client';
import { EmptyState, ErrorState, LoadingState, SlowLoadingNotice } from '../components/States';
import { formatDateTime, runStateLabel } from '../domain';
import { useResource, useSlowHint } from '../hooks/resources';
import { Link } from '../routing/router';

export function IntroPage({ slowAfterMs }: { readonly slowAfterMs: number }) {
  const caseResource = useResource((signal) => getCaseInfo(signal), []);
  const runsResource = useResource((signal) => listRuns(signal), []);
  const loading =
    caseResource.state.status === 'loading' || runsResource.state.status === 'loading';
  const slow = useSlowHint(loading, slowAfterMs);

  return (
    <article className="intro">
      <header className="page-header">
        <p className="eyebrow">A tribunal for hard decisions</p>
        <h1>Tribunal</h1>
        <p className="lede">
          One difficult decision is examined in public: four advocates argue it, two on each
          side, and three judges then rule separately. The final judgment belongs to you.
        </p>
        <p>
          <Link className="button primary" to="/case">
            Review the case
          </Link>
        </p>
      </header>

      {loading && (
        <>
          <LoadingState label="Loading the Tribunal…" />
          {slow && <SlowLoadingNotice />}
        </>
      )}

      {caseResource.state.status === 'error' && (
        <ErrorState message={caseResource.state.message} onRetry={caseResource.reload} />
      )}

      {caseResource.state.status === 'ready' && (
        <section className="panel" aria-labelledby="panel-heading">
          <h2 id="panel-heading">The panel</h2>
          <p>
            Four advocates argue the case, two for the defense and two for the prosecution.
            Three judges then rule separately, each from a different philosophical principle.
          </p>
          <div className="panel-grid">
            <div>
              <h3>Advocates</h3>
              <ul className="plain-list">
                {caseResource.state.data.advocates.map((advocate) => (
                  <li key={advocate.id}>
                    <strong>{advocate.name}</strong> <span className="meta">({advocate.side})</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Judges</h3>
              <ul className="plain-list">
                {caseResource.state.data.judges.map((judge) => (
                  <li key={judge.id}>
                    <strong>{judge.name}</strong>{' '}
                    <span className="meta">({judge.philosophicalBasis})</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <p className="notice">
            Each judge reaches a verdict alone, without seeing the others. The three verdicts are
            never merged into one answer, and the final judgment stays with you.
          </p>
        </section>
      )}

      <section className="panel" aria-labelledby="recent-trials-heading">
        <h2 id="recent-trials-heading">Recent trials</h2>
        <p className="meta">The newest stored trials, with no verdicts shown here.</p>
        {runsResource.state.status === 'loading' && (
          <LoadingState label="Loading recent trials…" />
        )}
        {runsResource.state.status === 'error' && (
          <ErrorState message={runsResource.state.message} onRetry={runsResource.reload} />
        )}
        {runsResource.state.status === 'ready' &&
          (runsResource.state.data.runs.length === 0 ? (
            <EmptyState>No trials yet. Review the case to start the first one.</EmptyState>
          ) : (
            <ul className="run-list" data-testid="recent-trials">
              {runsResource.state.data.runs.map((run) => (
                <li key={run.id}>
                  <Link to={`/runs/${run.id}`}>{run.title}</Link>
                  <p className="meta">
                    Version {run.version} · {runStateLabel(run)} ·{' '}
                    <time dateTime={run.createdAt}>{formatDateTime(run.createdAt)}</time>
                  </p>
                </li>
              ))}
            </ul>
          ))}
      </section>
    </article>
  );
}
