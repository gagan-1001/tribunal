import { useEffect, useState } from 'react';
import type { AgentView, RunView, Side } from '../api/types';
import { ApiError, describeApiError, getRun, retryAttempt } from '../api/client';
import { AdvocateCard } from '../components/AdvocateCard';
import { AgentProgress } from '../components/AgentProgress';
import { ChargeSheetDetails } from '../components/ChargeSheetDetails';
import { JudgeSection } from '../components/JudgeSection';
import type { RetryState } from '../components/RetryControls';
import {
  ErrorState,
  LoadingState,
  NotFoundState,
  SlowLoadingNotice,
} from '../components/States';
import { ADVOCATE_SIDES, formatDateTime, isJudgeId, stageLabel } from '../domain';
import { useSlowHint } from '../hooks/resources';
import { Link } from '../routing/router';

export interface TrialPageProps {
  readonly runId: string;
  readonly pollIntervalMs: number;
  readonly slowAfterMs: number;
}

function sideOf(agent: AgentView): Side | null {
  return isJudgeId(agent.id) ? null : ADVOCATE_SIDES[agent.id];
}

function describeRunState(run: RunView): string {
  if (run.completedAt !== null) return 'All three judges have completed.';
  if (!run.active) {
    return 'Stopped incomplete: this trial is not active and not all results were completed.';
  }
  const advocates = run.agents.filter((agent) => agent.stage === 'ADVOCATE');
  const judges = run.agents.filter((agent) => agent.stage === 'JUDGE');
  if (
    advocates.every((agent) => agent.status === 'COMPLETED') &&
    judges.every((agent) => agent.status === 'NOT_STARTED')
  ) {
    return 'In progress: all four advocates have finished; the judge stage is about to start.';
  }
  const running = run.agents
    .filter((agent) => agent.status === 'RUNNING')
    .map((agent) => agent.name);
  if (running.length > 0) {
    return `In progress: ${stageLabel(run.stage).toLowerCase()} is running (${running.join(', ')}).`;
  }
  const pending = run.agents
    .filter((agent) => agent.status === 'PENDING')
    .map((agent) => agent.name);
  if (pending.length > 0) {
    return `In progress: ${stageLabel(run.stage).toLowerCase()} is waiting to start (${pending.join(', ')}).`;
  }
  return `In progress: ${stageLabel(run.stage).toLowerCase()}.`;
}

export function TrialPage({ runId, pollIntervalMs, slowAfterMs }: TrialPageProps) {
  const [run, setRun] = useState<RunView | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [firstError, setFirstError] = useState<string | null>(null);
  const [connectionLost, setConnectionLost] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [retries, setRetries] = useState<Readonly<Record<string, RetryState>>>({});
  const slow = useSlowHint(run === null && !notFound && firstError === null, slowAfterMs);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();

    const tick = async (): Promise<void> => {
      try {
        const next = await getRun(runId, controller.signal);
        if (cancelled) return;
        setRun(next);
        setNotFound(false);
        setFirstError(null);
        setConnectionLost(false);
        // Fetch again only while the run is active. The next request starts
        // after this one finishes, so requests never overlap.
        if (next.active) {
          timer = setTimeout(() => void tick(), pollIntervalMs);
        }
      } catch (error: unknown) {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 404) {
          setNotFound(true);
          setFirstError(null);
          return;
        }
        setConnectionLost(true);
        setFirstError((current) => current ?? describeApiError(error));
        timer = setTimeout(() => void tick(), pollIntervalMs);
      }
    };

    void tick();
    return () => {
      cancelled = true;
      controller.abort();
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [runId, generation, pollIntervalMs]);

  const retry = async (agent: AgentView): Promise<void> => {
    const latest = agent.attempts[agent.attempts.length - 1];
    if (latest === undefined) return;
    setRetries((current) => ({
      ...current,
      [agent.id]: { busy: true, message: null },
    }));
    try {
      await retryAttempt(latest.id);
      setRetries((current) => ({
        ...current,
        [agent.id]: { busy: false, message: null },
      }));
      setGeneration((value) => value + 1);
    } catch (error: unknown) {
      setRetries((current) => ({
        ...current,
        [agent.id]: { busy: false, message: describeApiError(error) },
      }));
    }
  };

  if (notFound) {
    return (
      <NotFoundState title="Trial not found">
        <p>No trial exists at this address. It may have been mistyped, or the record may be gone.</p>
        <p>
          <Link to="/case">Review the case</Link>
        </p>
      </NotFoundState>
    );
  }

  if (run === null) {
    if (firstError !== null) {
      return (
        <ErrorState
          message={firstError}
          onRetry={() => setGeneration((value) => value + 1)}
        />
      );
    }
    return (
      <>
        <LoadingState label="Loading the trial…" />
        {slow && <SlowLoadingNotice />}
      </>
    );
  }

  const advocates = run.agents.filter((agent) => agent.stage === 'ADVOCATE');
  const judges = run.agents.filter((agent) => agent.stage === 'JUDGE');
  const failedAdvocates = advocates.filter((agent) => agent.status === 'FAILED');
  const failedJudges = judges.filter((agent) => agent.status === 'FAILED');
  const factCount = run.chargeSheet.agreedFacts.length;

  const advocateCards = (side: Side) =>
    advocates
      .filter((agent) => sideOf(agent) === side)
      .map((agent) => (
        <AdvocateCard
          key={agent.id}
          agent={agent}
          factCount={factCount}
          retry={retries[agent.id]}
          onRetry={() => void retry(agent)}
        />
      ));

  return (
    <article className="trial-page">
      <header className="trial-header">
        <p className="eyebrow">Trial record</p>
        <h1 className="case-question">{run.chargeSheet.question}</h1>
        <dl className="trial-meta">
          <div>
            <dt>Version</dt>
            <dd>Version {run.version}</dd>
          </div>
          <div>
            <dt>State</dt>
            <dd aria-live="polite">{describeRunState(run)}</dd>
          </div>
          <div>
            <dt>Opened</dt>
            <dd>
              <time dateTime={run.createdAt}>{formatDateTime(run.createdAt)}</time>
            </dd>
          </div>
        </dl>
        {run.active && (
          <p className="hint">
            A real trial can take several minutes: each of the seven agents makes its own model
            call, and the judges wait until all four advocates have valid results.
          </p>
        )}
      </header>

      {connectionLost && (
        <p className="connection-lost" role="status" aria-live="polite">
          Connection lost. Showing the last saved state and trying again…
        </p>
      )}

      {failedAdvocates.length > 0 && (
        <p className="notice notice--warning">
          The judges cannot start until all four advocates succeed. Failed:{' '}
          {failedAdvocates.map((agent, index) => (
            <span key={agent.id}>
              {index > 0 ? ', ' : ''}
              <a href={`#advocate-${agent.id}`}>{agent.name}</a>
            </span>
          ))}
          . Retry each failed advocate below.
        </p>
      )}

      {failedJudges.length > 0 && (
        <p className="notice notice--warning">
          Failed judges:{' '}
          {failedJudges.map((agent, index) => (
            <span key={agent.id}>
              {index > 0 ? ', ' : ''}
              <a href={`#judge-${agent.id}`}>{agent.name}</a>
            </span>
          ))}
          . Each failed judge keeps its own section below with the reason and a Retry action.
        </p>
      )}

      <AgentProgress agents={run.agents} />

      <ChargeSheetDetails chargeSheet={run.chargeSheet} />

      <section className="panel" aria-labelledby="arguments-heading">
        <h2 id="arguments-heading">Advocate arguments</h2>
        <p className="meta">
          Each advocate argues alone from the charge sheet and its own profile. Opposing
          advocates are grouped together so their arguments are easy to compare.
        </p>
        <section
          className="side-section"
          data-testid="defense-arguments"
          aria-labelledby="defense-heading"
        >
          <h3 id="defense-heading">Defense</h3>
          <div className="card-grid">{advocateCards('Defense')}</div>
        </section>
        <section
          className="side-section"
          data-testid="prosecution-arguments"
          aria-labelledby="prosecution-heading"
        >
          <h3 id="prosecution-heading">Prosecution</h3>
          <div className="card-grid">{advocateCards('Prosecution')}</div>
        </section>
      </section>

      <section className="panel" aria-labelledby="verdicts-heading">
        <h2 id="verdicts-heading">Judge verdicts</h2>
        <p className="meta">
          Every judge sees the charge sheet and the four advocate arguments, its own profile,
          and never another judge&apos;s verdict. Each verdict stands alone.
        </p>
        <div className="judge-grid">
          {judges.map((judge) => (
            <JudgeSection
              key={judge.id}
              judge={judge}
              factCount={factCount}
              retry={retries[judge.id]}
              onRetry={() => void retry(judge)}
            />
          ))}
        </div>
      </section>

      <section className="final-judgment" aria-labelledby="final-heading">
        <h2 id="final-heading">Your final judgment</h2>
        <p>
          These are three independent judgments. Each judge reasoned from its own principle, and
          Tribunal does not choose between them or suggest which one is right.
        </p>
        <p>
          <strong>The final decision belongs to you.</strong> Read the arguments and the three
          verdicts, then decide for yourself.
        </p>
      </section>
    </article>
  );
}
