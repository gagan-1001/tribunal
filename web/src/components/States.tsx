import type { ReactNode } from 'react';
import { Link } from '../routing/router';

export function LoadingState({ label }: { readonly label: string }) {
  return (
    <p className="loading" role="status">
      <span className="spinner" aria-hidden="true" />
      {label}
    </p>
  );
}

export function SlowLoadingNotice() {
  return (
    <p className="hint" role="status">
      The free server sleeps when idle, so the first load can take about a minute. Thank you for
      waiting.
    </p>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  readonly message: string;
  readonly onRetry?: () => void;
}) {
  return (
    <div className="state state--error" role="alert">
      <p>{message}</p>
      {onRetry !== undefined && (
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ children }: { readonly children: ReactNode }) {
  return <p className="state state--empty">{children}</p>;
}

export function NotFoundState({
  title,
  children,
}: {
  readonly title: string;
  readonly children?: ReactNode;
}) {
  return (
    <section className="state state--not-found">
      <h1>{title}</h1>
      {children}
      <p>
        <Link to="/">Back to the introduction</Link>
      </p>
    </section>
  );
}
