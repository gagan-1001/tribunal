import { useEffect, useState } from 'react';

type HealthState = 'loading' | 'ok' | 'error';

export function App() {
  const [health, setHealth] = useState<HealthState>('loading');

  useEffect(() => {
    const controller = new AbortController();

    async function checkHealth() {
      try {
        const response = await fetch('/api/health', { signal: controller.signal });
        if (!response.ok) {
          throw new Error('Health request failed');
        }
        const body: unknown = await response.json();
        const healthy =
          typeof body === 'object' &&
          body !== null &&
          'status' in body &&
          (body as { status: unknown }).status === 'ok';
        setHealth(healthy ? 'ok' : 'error');
      } catch {
        if (!controller.signal.aborted) {
          setHealth('error');
        }
      }
    }

    void checkHealth();

    return () => {
      controller.abort();
    };
  }, []);

  return (
    <main className="page">
      <h1>Tribunal</h1>
      <p className="purpose">
        Tribunal puts one hard decision before a panel of language-model agents: four advocates
        argue it, three judges rule separately, and the final judgment stays with the user.
      </p>
      <section className="health" aria-live="polite">
        <h2>Server status</h2>
        {health === 'loading' && <p>Checking server status…</p>}
        {health === 'ok' && <p className="status status--ok">The server is running.</p>}
        {health === 'error' && (
          <p className="status status--error">
            The server health check failed. The server may be unavailable.
          </p>
        )}
      </section>
    </main>
  );
}
