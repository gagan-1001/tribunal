import { useEffect } from 'react';
import { NotFoundState } from './components/States';
import { CasePage } from './pages/CasePage';
import { IntroPage } from './pages/IntroPage';
import { TrialPage } from './pages/TrialPage';
import { Link, parseRoute, RouterProvider, useRouter } from './routing/router';

export interface AppProps {
  /** Poll interval for an active trial; tests use a short value. */
  readonly pollIntervalMs?: number;
  /** How long a load may take before the cold-start hint appears. */
  readonly slowAfterMs?: number;
}

function RouteView({ pollIntervalMs = 2000, slowAfterMs = 5000 }: AppProps) {
  const { path } = useRouter();
  const route = parseRoute(path);

  useEffect(() => {
    document.title =
      route.name === 'trial'
        ? 'Trial · Tribunal'
        : route.name === 'case'
          ? 'Charge sheet · Tribunal'
          : 'Tribunal';
  }, [route.name]);

  switch (route.name) {
    case 'intro':
      return <IntroPage slowAfterMs={slowAfterMs} />;
    case 'case':
      return <CasePage slowAfterMs={slowAfterMs} />;
    case 'trial':
      return (
        <TrialPage
          runId={route.runId}
          pollIntervalMs={pollIntervalMs}
          slowAfterMs={slowAfterMs}
        />
      );
    case 'not-found':
      return (
        <NotFoundState title="Page not found">
          <p>The address {route.path} does not match a page in Tribunal.</p>
        </NotFoundState>
      );
  }
}

export function App(props: AppProps = {}) {
  return (
    <RouterProvider>
      <div className="shell">
        <a className="skip-link" href="#main-content">
          Skip to main content
        </a>
        <header className="site-header">
          <div className="site-header-inner">
            <Link className="brand" to="/">
              Tribunal
            </Link>
            <nav className="site-nav" aria-label="Main">
              <ul>
                <li>
                  <Link to="/">Introduction</Link>
                </li>
                <li>
                  <Link to="/case">Charge sheet</Link>
                </li>
              </ul>
            </nav>
          </div>
        </header>
        <main id="main-content" tabIndex={-1}>
          <RouteView {...props} />
        </main>
        <footer className="site-footer">
          <p>TRB-JS-001 · Three separate verdicts. The final judgment belongs to you.</p>
        </footer>
      </div>
    </RouterProvider>
  );
}
