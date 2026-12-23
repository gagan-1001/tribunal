// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  installFetch,
  jsonResponse,
  makeCaseInfo,
  makeRunSummary,
  renderAt,
  RUN_ID,
} from './helpers';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

function serveCaseAndRuns(runs: unknown[] = [], caseInfo = makeCaseInfo()) {
  return installFetch((url) => {
    if (url === '/api/case') return jsonResponse(caseInfo);
    if (url === '/api/runs') return jsonResponse({ runs });
    return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
  });
}

describe('introduction screen', () => {
  it('shows the name, purpose, all four advocates, all three judges and the final judgment notice', async () => {
    serveCaseAndRuns();
    renderAt('/');

    expect(await screen.findByRole('heading', { level: 1, name: 'Tribunal' })).toBeTruthy();
    expect(screen.getAllByText(/four advocates/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/three judges/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/final judgment/i).length).toBeGreaterThan(0);
    for (const name of ['Jon Snow', 'Tyrion Lannister', 'Daenerys Targaryen', 'Grey Worm']) {
      expect(screen.getByText(name)).toBeTruthy();
    }
    for (const name of [
      'Judge A — Duty and Right',
      'Judge B — Harm and Liberty',
      'Judge C — Power and Responsibility',
    ]) {
      expect(screen.getByText(name)).toBeTruthy();
    }
    expect(screen.getByRole('link', { name: /review the case/i })).toBeTruthy();
  });

  it('lists recent trials with version, title, state and time, but never verdicts', async () => {
    serveCaseAndRuns([
      makeRunSummary({ id: RUN_ID, version: 2, title: 'A second trial', stage: 'COMPLETED' }),
      makeRunSummary({
        id: '99999999-9999-4999-8999-999999999999',
        version: 1,
        title: 'A first trial',
        stage: 'ADVOCATE',
        active: true,
        completedAt: null,
      }),
    ]);
    renderAt('/');

    const recent = await screen.findByTestId('recent-trials');
    expect(within(recent).getByText('A second trial')).toBeTruthy();
    expect(within(recent).getByText('A first trial')).toBeTruthy();
    expect(within(recent).getByText(/version 2/i)).toBeTruthy();
    expect(within(recent).getByText(/version 1/i)).toBeTruthy();
    expect(within(recent).getByText(/in progress/i)).toBeTruthy();
    expect(recent.querySelectorAll('time').length).toBeGreaterThanOrEqual(2);
    expect(recent.textContent).not.toMatch(/JUSTIFIED/);
  });

  it('shows an empty state when no trials exist', async () => {
    serveCaseAndRuns([]);
    renderAt('/');
    expect(await screen.findByText(/no trials yet/i)).toBeTruthy();
  });

  it('shows an error state with a retry when the case cannot be loaded', async () => {
    installFetch(() =>
      jsonResponse({ error: { code: 'SERVER_ERROR', message: 'The server failed.' } }, 500),
    );
    renderAt('/');
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /try again/i }).length).toBeGreaterThan(0);
  });

  it('keeps real URLs through navigation and the Back button', async () => {
    serveCaseAndRuns();
    const user = userEvent.setup();
    renderAt('/');

    await user.click(await screen.findByRole('link', { name: /review the case/i }));
    expect(window.location.pathname).toBe('/case');

    window.history.back();
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Tribunal' })).toBeTruthy();
  });

  it('renders a trial URL directly after a reload', async () => {
    installFetch((url) => {
      if (url === `/api/runs/${RUN_ID}`) {
        return jsonResponse({
          id: RUN_ID,
          version: 1,
          stage: 'ADVOCATE',
          active: false,
          createdAt: '2026-12-23T10:00:00.000Z',
          startedAt: '2026-12-23T10:00:00.000Z',
          completedAt: null,
          chargeSheet: { ...makeCaseInfo().chargeSheet, id: 'charge-1', createdAt: '2026-12-23T10:00:00.000Z' },
          agents: [],
        });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
    });
    renderAt(`/runs/${RUN_ID}`);
    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy();
  });

  it('shows a not-found page for an unknown URL', async () => {
    serveCaseAndRuns();
    renderAt('/does-not-exist');
    expect(await screen.findByRole('heading', { name: /page not found/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /back to the introduction/i })).toBeTruthy();
  });
});
