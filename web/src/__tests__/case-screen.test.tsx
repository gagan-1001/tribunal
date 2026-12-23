// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StartRunRequest } from '../../../shared/api.js';
import {
  installFetch,
  jsonResponse,
  makeCaseInfo,
  makeRun,
  OTHER_RUN_ID,
  PUBLIC_NOTICE,
  renderAt,
  RUN_ID,
} from './helpers';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

describe('charge sheet screen', () => {
  it('prefills every field from the API and shows the exact notice', async () => {
    const caseInfo = makeCaseInfo();
    installFetch((url) => {
      if (url === '/api/case') return jsonResponse(caseInfo);
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
    });
    renderAt('/case');

    expect(await screen.findByText(PUBLIC_NOTICE)).toBeTruthy();
    expect((screen.getByLabelText(/case id/i) as HTMLInputElement).value).toBe(
      caseInfo.chargeSheet.caseId,
    );
    expect((screen.getByLabelText(/case title/i) as HTMLInputElement).value).toBe(
      caseInfo.chargeSheet.title,
    );
    expect((screen.getByLabelText(/defendant/i) as HTMLInputElement).value).toBe('Jon Snow');
    expect((screen.getByLabelText(/affected party/i) as HTMLInputElement).value).toBe(
      'Daenerys Targaryen',
    );
    expect((screen.getByLabelText(/exact question/i) as HTMLTextAreaElement).value).toBe(
      caseInfo.chargeSheet.question,
    );
    expect(screen.getByText('JUSTIFIED')).toBeTruthy();
    expect(screen.getByText('NOT JUSTIFIED')).toBeTruthy();
  });

  it('shows version 1 and version 2 with their descriptions and each participant model', async () => {
    installFetch(() => jsonResponse(makeCaseInfo()));
    renderAt('/case');

    expect(await screen.findByRole('radio', { name: /version 1/i })).toBeTruthy();
    const versionTwo = screen.getByRole('radio', { name: /version 2/i });
    expect(versionTwo).toBeTruthy();
    expect(screen.getByText(/one model plays all seven participants/i)).toBeTruthy();
    expect(screen.getByText(/each of the seven participants is played by a different model/i)).toBeTruthy();
    expect(screen.getAllByText('z-ai/glm-5.3').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('google/gemini-3.1-flash-lite')).toBeTruthy();
    expect(screen.getByText('minimax/minimax-m3')).toBeTruthy();
  });

  it('keeps typed values, shows each message beside its field and item, and focuses the summary on a 400', async () => {
    installFetch((url, init) => {
      if (url === '/api/case') return jsonResponse(makeCaseInfo());
      if (url === '/api/runs' && init.method === 'POST') {
        return jsonResponse(
          {
            error: {
              code: 'INVALID_CHARGE_SHEET',
              message: 'The charge sheet has invalid fields.',
              issues: [
                { field: 'question', message: 'question must not be empty.' },
                { field: 'agreedFacts', item: 1, message: 'agreedFacts item 1 must not be empty.' },
              ],
            },
          },
          400,
        );
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
    });
    const user = userEvent.setup();
    renderAt('/case');

    const title = await screen.findByLabelText(/case title/i);
    await user.clear(title);
    await user.type(title, 'My kept title');
    await user.clear(screen.getByLabelText(/exact question/i));
    await user.click(screen.getByRole('button', { name: /start version 1 trial/i }));

    expect((await screen.findAllByText('Exact question must not be empty.')).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Agreed fact 1 must not be empty.').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/agreedFacts/)).toBeNull();
    expect(screen.queryByText('question must not be empty.')).toBeNull();
    expect((screen.getByLabelText(/case title/i) as HTMLInputElement).value).toBe(
      'My kept title',
    );
    const summary = screen.getByTestId('submission-summary');
    await waitFor(() => expect(document.activeElement).toBe(summary));
  });

  it('starts a trial only from the Start button, not from Enter in a single-line field', async () => {
    let posts = 0;
    installFetch((url, init) => {
      if (url === '/api/case') return jsonResponse(makeCaseInfo());
      if (url === '/api/runs' && init.method === 'POST') {
        posts += 1;
        return jsonResponse({ runId: RUN_ID }, 202);
      }
      if (url === `/api/runs/${RUN_ID}`) return jsonResponse(makeRun({ id: RUN_ID }));
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
    });
    const user = userEvent.setup();
    renderAt('/case');

    const title = await screen.findByLabelText(/case title/i);
    title.focus();
    await user.keyboard('{Enter}');
    expect(posts).toBe(0);

    const question = screen.getByLabelText(/exact question/i);
    await user.clear(question);
    await user.type(question, 'first line{Enter}second line');
    expect((question as HTMLTextAreaElement).value).toBe('first line\nsecond line');
    expect(posts).toBe(0);

    const button = screen.getByRole('button', { name: /start version 1 trial/i });
    button.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(posts).toBe(1));
  });

  it('sends the selected version with the charge sheet', async () => {
    let posted: StartRunRequest | undefined;
    installFetch((url, init) => {
      if (url === '/api/case') return jsonResponse(makeCaseInfo());
      if (url === '/api/runs' && init.method === 'POST') {
        posted = JSON.parse(String(init.body)) as StartRunRequest;
        return jsonResponse({ runId: RUN_ID }, 202);
      }
      if (url === `/api/runs/${RUN_ID}`) return jsonResponse(makeRun({ id: RUN_ID }));
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
    });
    const user = userEvent.setup();
    renderAt('/case');

    await user.click(await screen.findByRole('radio', { name: /version 2/i }));
    await user.click(screen.getByRole('button', { name: /start version 2 trial/i }));

    await waitFor(() => expect(posted).toBeDefined());
    expect(posted?.version).toBe(2);
    expect(posted?.chargeSheet.caseId).toBe('TRB-JS-001');
    await waitFor(() => expect(window.location.pathname).toBe(`/runs/${RUN_ID}`));
  });

  it('links to the active trial on ACTIVE_RUN and keeps the form', async () => {
    installFetch((url, init) => {
      if (url === '/api/case') return jsonResponse(makeCaseInfo());
      if (url === '/api/runs' && init.method === 'POST') {
        return jsonResponse(
          {
            error: {
              code: 'ACTIVE_RUN',
              message: 'Another trial is active. Wait for it to finish or retry it later.',
              runId: OTHER_RUN_ID,
            },
          },
          409,
        );
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
    });
    const user = userEvent.setup();
    renderAt('/case');

    const title = await screen.findByLabelText(/case title/i);
    await user.clear(title);
    await user.type(title, 'Kept after ACTIVE_RUN');
    await user.click(screen.getByRole('button', { name: /start version 1 trial/i }));

    const link = await screen.findByRole('link', { name: /open the active trial/i });
    expect(link.getAttribute('href')).toBe(`/runs/${OTHER_RUN_ID}`);
    expect((screen.getByLabelText(/case title/i) as HTMLInputElement).value).toBe(
      'Kept after ACTIVE_RUN',
    );
  });

  it('shows the daily limit message and keeps the form', async () => {
    installFetch((url, init) => {
      if (url === '/api/case') return jsonResponse(makeCaseInfo());
      if (url === '/api/runs' && init.method === 'POST') {
        return jsonResponse(
          {
            error: {
              code: 'DAILY_LIMIT',
              message:
                'Daily model call limit reached. The limit resets at 00:00 UTC and no agent was started.',
            },
          },
          429,
        );
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
    });
    const user = userEvent.setup();
    renderAt('/case');

    const title = await screen.findByLabelText(/case title/i);
    await user.clear(title);
    await user.type(title, 'Kept after DAILY_LIMIT');
    await user.click(screen.getByRole('button', { name: /start version 1 trial/i }));

    expect(await screen.findByText(/daily model call limit reached/i)).toBeTruthy();
    expect((screen.getByLabelText(/case title/i) as HTMLInputElement).value).toBe(
      'Kept after DAILY_LIMIT',
    );
  });

  it('starts only one run when the start button is pressed twice', async () => {
    let resolvePost!: (response: Response) => void;
    const postPromise = new Promise<Response>((resolve) => {
      resolvePost = resolve;
    });
    let posts = 0;
    installFetch((url, init) => {
      if (url === '/api/case') return jsonResponse(makeCaseInfo());
      if (url === '/api/runs' && init.method === 'POST') {
        posts += 1;
        return postPromise;
      }
      if (url === `/api/runs/${RUN_ID}`) return jsonResponse(makeRun({ id: RUN_ID }));
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
    });
    const user = userEvent.setup();
    renderAt('/case');

    const button = await screen.findByRole('button', { name: /start version 1 trial/i });
    await user.click(button);
    await user.click(button);
    expect(posts).toBe(1);

    resolvePost(jsonResponse({ runId: RUN_ID }, 202));
    await waitFor(() => expect(window.location.pathname).toBe(`/runs/${RUN_ID}`));
  });

  it('adds and removes list items within the API limits', async () => {
    installFetch(() => jsonResponse(makeCaseInfo()));
    const user = userEvent.setup();
    renderAt('/case');

    await screen.findByLabelText(/case title/i);
    const facts = screen.getByRole('group', { name: /agreed facts/i });
    expect(within(facts).getAllByRole('textbox').length).toBe(3);
    await user.click(within(facts).getByRole('button', { name: /add agreed fact/i }));
    expect(within(facts).getAllByRole('textbox').length).toBe(4);
    await user.click(within(facts).getByRole('button', { name: /remove agreed fact 4/i }));
    expect(within(facts).getAllByRole('textbox').length).toBe(3);
    await user.click(within(facts).getByRole('button', { name: /remove agreed fact 3/i }));
    await user.click(within(facts).getByRole('button', { name: /remove agreed fact 2/i }));
    expect(within(facts).getAllByRole('textbox').length).toBe(1);
    expect(within(facts).getByRole('button', { name: /remove agreed fact 1/i })).toHaveProperty(
      'disabled',
      true,
    );
  });
});
