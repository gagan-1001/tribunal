// A small history-based router: real URLs, reloads and the Back button work
// without adding a router dependency.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react';

export type Route =
  | { readonly name: 'intro' }
  | { readonly name: 'case' }
  | { readonly name: 'trial'; readonly runId: string }
  | { readonly name: 'not-found'; readonly path: string };

export function parseRoute(path: string): Route {
  const pathname = path.split('?')[0] ?? '/';
  const normalized = pathname.replace(/\/+$/u, '') || '/';
  if (normalized === '/') return { name: 'intro' };
  if (normalized === '/case') return { name: 'case' };
  const trial = /^\/runs\/([^/]+)$/u.exec(normalized);
  if (trial !== null && trial[1] !== undefined) {
    try {
      return { name: 'trial', runId: decodeURIComponent(trial[1]) };
    } catch {
      return { name: 'not-found', path: pathname };
    }
  }
  return { name: 'not-found', path: pathname };
}

interface RouterValue {
  readonly path: string;
  readonly navigate: (to: string, options?: { readonly replace?: boolean }) => void;
}

const RouterContext = createContext<RouterValue | null>(null);

export function useRouter(): RouterValue {
  const value = useContext(RouterContext);
  if (value === null) {
    throw new Error('useRouter must be used inside RouterProvider.');
  }
  return value;
}

export function RouterProvider({ children }: { readonly children: ReactNode }) {
  const [path, setPath] = useState(
    () => window.location.pathname + window.location.search,
  );

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname + window.location.search);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: string, options?: { readonly replace?: boolean }) => {
    if (options?.replace === true) {
      window.history.replaceState({}, '', to);
    } else {
      window.history.pushState({}, '', to);
    }
    setPath(to);
  }, []);

  const value = useMemo(() => ({ path, navigate }), [path, navigate]);
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function Link({
  to,
  children,
  onClick,
  ...rest
}: { readonly to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { navigate } = useRouter();
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    navigate(to);
  };
  return (
    <a {...rest} href={to} onClick={handleClick}>
      {children}
    </a>
  );
}
