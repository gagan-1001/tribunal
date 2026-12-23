import { getCaseInfo } from '../api/client';
import { ChargeSheetForm } from '../components/ChargeSheetForm';
import { ErrorState, LoadingState, SlowLoadingNotice } from '../components/States';
import { useResource, useSlowHint } from '../hooks/resources';
import { useRouter } from '../routing/router';

export function CasePage({ slowAfterMs }: { readonly slowAfterMs: number }) {
  const { navigate } = useRouter();
  const { state, reload } = useResource((signal) => getCaseInfo(signal), []);
  const slow = useSlowHint(state.status === 'loading', slowAfterMs);

  return (
    <article className="case-page">
      <header className="page-header">
        <p className="eyebrow">Step 1 of 2 · Charge sheet</p>
        <h1>Review the charge sheet</h1>
        <p className="lede">
          The case opens already filled in. Check each field, choose a version, and start the
          trial when it is ready.
        </p>
      </header>

      {state.status === 'loading' && (
        <>
          <LoadingState label="Loading the charge sheet…" />
          {slow && <SlowLoadingNotice />}
        </>
      )}
      {state.status === 'error' && <ErrorState message={state.message} onRetry={reload} />}
      {state.status === 'ready' && (
        <ChargeSheetForm
          caseInfo={state.data}
          onStarted={(runId) => navigate(`/runs/${runId}`)}
        />
      )}
    </article>
  );
}
