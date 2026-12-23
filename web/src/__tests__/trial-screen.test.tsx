// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AGENT_INFO,
  installFetch,
  jsonResponse,
  makeAdvocateResult,
  makeAgent,
  makeAttempt,
  makeCompletedRun,
  makeJudgeResult,
  makeRun,
  renderAt,
  RUN_ID,
} from './helpers';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

const FORBIDDEN_COMBINED = /majority|winner|ranking|average|combined|consensus|two of three|2 of 3/i;

describe('trial screen', () => {
  it('puts the case question first and shows version, state, stage and progress for all seven agents', async () => {
    const run = makeRun({
      active: true,
      agents: [
        makeAgent('jon-snow', { status: 'RUNNING' }),
        makeAgent('tyrion-lannister'),
        makeAgent('daenerys-targaryen'),
        makeAgent('grey-worm'),
        makeAgent('judge-a'),
        makeAgent('judge-b'),
        makeAgent('judge-c'),
      ],
    });
    installFetch(() => jsonResponse(run));
    renderAt(`/runs/${RUN_ID}`, { pollIntervalMs: 5000 });

    expect(await screen.findByRole('heading', { level: 1, name: run.chargeSheet.question })).toBeTruthy();
    expect(screen.getByText(/version 1/i)).toBeTruthy();
    expect(screen.getByText(/advocate stage/i)).toBeTruthy();
    expect(screen.getByText(/several minutes/i)).toBeTruthy();

    const progress = screen.getByTestId('agent-progress');
    for (const id of Object.keys(AGENT_INFO) as Array<keyof typeof AGENT_INFO>) {
      expect(within(progress).getByText(AGENT_INFO[id].name)).toBeTruthy();
    }
  });

  it('shows every status with words, and only COMPLETED looks finished', async () => {
    const run = makeRun({
      active: true,
      agents: [
        makeAgent('jon-snow', { status: 'COMPLETED' }),
        makeAgent('tyrion-lannister', { status: 'RUNNING' }),
        makeAgent('daenerys-targaryen', { status: 'PENDING' }),
        makeAgent('grey-worm', { status: 'FAILED' }),
        makeAgent('judge-a'),
        makeAgent('judge-b', { status: 'RUNNING' }),
        makeAgent('judge-c', { status: 'FAILED' }),
      ],
    });
    installFetch(() => jsonResponse(run));
    renderAt(`/runs/${RUN_ID}`, { pollIntervalMs: 5000 });

    await screen.findByRole('heading', { level: 1, name: run.chargeSheet.question });
    const progress = screen.getByTestId('agent-progress');
    expect(within(progress).getByText('Completed and validated')).toBeTruthy();
    expect(within(progress).getByText('Not started')).toBeTruthy();
    expect(within(progress).getAllByText('Running').length).toBe(2);
    expect(within(progress).getAllByText('Failed').length).toBe(2);
    expect(within(progress).getByText('Pending')).toBeTruthy();

    const completed = screen.getByTestId('progress-status-jon-snow').querySelector('.status-badge');
    expect(completed?.className).toContain('status-badge--completed');
    expect(
      screen.getByTestId('progress-status-judge-a').querySelector('.status-badge')?.className,
    ).toContain('status-badge--not-started');
    expect(screen.getByTestId('progress-status-grey-worm').textContent).toBe('Failed');
  });

  it('shows each advocate argument in full, grouped by side, with fact numbers', async () => {
    const result = makeAdvocateResult('Jon Snow');
    const run = makeRun({
      agents: [
        makeAgent('jon-snow', {
          status: 'COMPLETED',
          attempts: [makeAttempt({ status: 'COMPLETED', result })],
        }),
        makeAgent('tyrion-lannister'),
        makeAgent('daenerys-targaryen'),
        makeAgent('grey-worm'),
        makeAgent('judge-a'),
        makeAgent('judge-b'),
        makeAgent('judge-c'),
      ],
    });
    installFetch(() => jsonResponse(run));
    renderAt(`/runs/${RUN_ID}`);

    const card = await screen.findByTestId('advocate-card-jon-snow');
    expect(within(card).getByText(/the killing was justified because/i)).toBeTruthy();
    expect(within(card).getByText('Jon Snow first point.')).toBeTruthy();
    expect(within(card).getByText('Jon Snow second point.')).toBeTruthy();
    expect(within(card).getByText('Jon Snow third point.')).toBeTruthy();
    expect(within(card).getAllByRole('link', { name: /^Fact \d+$/ }).length).toBe(3);
    expect(within(card).getByText(/strongest objection/i)).toBeTruthy();
    expect(within(card).getByText(/there was no working process/i)).toBeTruthy();
    expect(within(card).getByText(/whether Jon could have restrained/i)).toBeTruthy();
    expect(within(card).getByText(/judge the decision Jon had to make/i)).toBeTruthy();

    expect(screen.getByTestId('defense-arguments')).toBeTruthy();
    expect(screen.getByTestId('prosecution-arguments')).toBeTruthy();
    expect(
      screen.getByTestId('defense-arguments').contains(screen.getByTestId('advocate-card-jon-snow')),
    ).toBe(true);
    expect(
      screen
        .getByTestId('prosecution-arguments')
        .contains(screen.getByTestId('advocate-card-grey-worm')),
    ).toBe(true);
  });

  it('shows three separate judge sections with equal verdict weight and no combined result', async () => {
    const run = makeCompletedRun();
    installFetch(() => jsonResponse(run));
    const { container } = renderAt(`/runs/${RUN_ID}`, {});

    await screen.findByRole('heading', { level: 1, name: run.chargeSheet.question });
    const sections = screen.getAllByTestId(/^judge-section-judge-/);
    expect(sections.length).toBe(3);

    const verdicts = ['judge-a', 'judge-b', 'judge-c'].map((id) =>
      screen.getByTestId(`verdict-${id}`),
    );
    expect(verdicts[0]?.textContent).toBe('JUSTIFIED');
    expect(verdicts[1]?.textContent).toBe('NOT JUSTIFIED');
    expect(verdicts[2]?.textContent).toBe('JUSTIFIED');
    expect(new Set(verdicts.map((verdict) => verdict.className)).size).toBe(1);

    for (const id of ['judge-a', 'judge-b', 'judge-c'] as const) {
      const section = screen.getByTestId(`judge-section-${id}`);
      expect(within(section).getByRole('heading', { name: 'Main principle' })).toBeTruthy();
      expect(within(section).getByText(/equal respect for persons/i)).toBeTruthy();
      expect(within(section).getByRole('heading', { name: 'Reasons' })).toBeTruthy();
      expect(within(section).getByText(/first reason/i)).toBeTruthy();
      expect(within(section).getByText(/second reason/i)).toBeTruthy();
      expect(
        within(section).getByRole('heading', { name: 'Strongest objection and answer' }),
      ).toBeTruthy();
      expect(within(section).getByText(/the killing was private force/i)).toBeTruthy();
      expect(within(section).getByText(/authority that could judge her had collapsed/i)).toBeTruthy();
      expect(
        within(section).getByRole('heading', { name: /doubt that could change the verdict/i }),
      ).toBeTruthy();
      expect(within(section).getByText(/a peaceful alternative was really available/i)).toBeTruthy();
    }

    expect(container.textContent ?? '').not.toMatch(FORBIDDEN_COMBINED);
  });

  it('shows model text containing HTML as plain text', async () => {
    const html = '<img src=x onerror="alert(1)"> and <script>alert(1)</script>';
    const result = makeAdvocateResult('Jon Snow');
    const run = makeRun({
      agents: [
        makeAgent('jon-snow', {
          status: 'COMPLETED',
          attempts: [
            makeAttempt({
              status: 'COMPLETED',
              result: { ...result, position: html },
            }),
          ],
        }),
        makeAgent('tyrion-lannister'),
        makeAgent('daenerys-targaryen'),
        makeAgent('grey-worm'),
        makeAgent('judge-a'),
        makeAgent('judge-b'),
        makeAgent('judge-c'),
      ],
    });
    installFetch(() => jsonResponse(run));
    const { container } = renderAt(`/runs/${RUN_ID}`);

    expect(await screen.findByText(html)).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
  });

  it('shows the requested model and the used model only when it differs', async () => {
    const run = makeRun({
      agents: [
        makeAgent('jon-snow', {
          status: 'COMPLETED',
          modelRequested: 'requested/model-a',
          modelUsed: 'used/model-b',
          attempts: [
            makeAttempt({
              status: 'COMPLETED',
              modelRequested: 'requested/model-a',
              modelUsed: 'used/model-b',
              result: makeAdvocateResult('Jon Snow'),
            }),
          ],
        }),
        makeAgent('tyrion-lannister', {
          status: 'COMPLETED',
          modelRequested: 'same/model',
          modelUsed: 'same/model',
          attempts: [
            makeAttempt({
              status: 'COMPLETED',
              modelRequested: 'same/model',
              modelUsed: 'same/model',
              result: makeAdvocateResult('Tyrion Lannister'),
            }),
          ],
        }),
        makeAgent('daenerys-targaryen'),
        makeAgent('grey-worm'),
        makeAgent('judge-a'),
        makeAgent('judge-b'),
        makeAgent('judge-c'),
      ],
    });
    installFetch(() => jsonResponse(run));
    renderAt(`/runs/${RUN_ID}`);

    const jon = await screen.findByTestId('advocate-card-jon-snow');
    expect(within(jon).getByText('requested/model-a')).toBeTruthy();
    expect(within(jon).getByText('used/model-b')).toBeTruthy();

    const tyrion = screen.getByTestId('advocate-card-tyrion-lannister');
    expect(within(tyrion).getByText('same/model')).toBeTruthy();
    expect(within(tyrion).queryByText(/model used/i)).toBeNull();
  });

  it('lets each fact number point to the fact in this run charge sheet', async () => {
    const run = makeRun({
      agents: [
        makeAgent('jon-snow', {
          status: 'COMPLETED',
          attempts: [
            makeAttempt({ status: 'COMPLETED', result: makeAdvocateResult('Jon Snow') }),
          ],
        }),
        makeAgent('tyrion-lannister'),
        makeAgent('daenerys-targaryen'),
        makeAgent('grey-worm'),
        makeAgent('judge-a'),
        makeAgent('judge-b'),
        makeAgent('judge-c'),
      ],
    });
    installFetch(() => jsonResponse(run));
    renderAt(`/runs/${RUN_ID}`);

    const card = await screen.findByTestId('advocate-card-jon-snow');
    const factTwo = within(card).getByRole('link', { name: 'Fact 2' });
    expect(factTwo.getAttribute('href')).toBe('#fact-2');
    expect(document.getElementById('fact-2')?.textContent).toContain(
      'Jon saw the destruction and the dead civilians.',
    );
    expect(screen.getByText(/open the charge sheet used in this trial/i)).toBeTruthy();
  });

  it('shows a failure with its message and broken rules, never a verdict or blank result', async () => {
    const run = makeRun({
      stage: 'JUDGE',
      active: false,
      agents: [
        makeAgent('jon-snow', {
          status: 'COMPLETED',
          attempts: [makeAttempt({ status: 'COMPLETED', result: makeAdvocateResult('Jon Snow') })],
        }),
        makeAgent('tyrion-lannister'),
        makeAgent('daenerys-targaryen'),
        makeAgent('grey-worm'),
        makeAgent('judge-a', {
          status: 'COMPLETED',
          attempts: [
            makeAttempt({ status: 'COMPLETED', result: makeJudgeResult('JUSTIFIED', 'Judge A') }),
          ],
        }),
        makeAgent('judge-b', {
          status: 'FAILED',
          canRetry: true,
          attempts: [
            makeAttempt({
              status: 'FAILED',
              result: null,
              failureCode: 'INVALID_FORMAT',
              failureSummary: 'The answer did not follow the required format.',
              brokenRules: ['verdict must be exactly "JUSTIFIED" or exactly "NOT JUSTIFIED".'],
            }),
          ],
        }),
        makeAgent('judge-c'),
      ],
    });
    installFetch(() => jsonResponse(run));
    renderAt(`/runs/${RUN_ID}`);

    const failed = await screen.findByTestId('judge-section-judge-b');
    expect(within(failed).getByText(/did not follow the required format/i)).toBeTruthy();
    expect(within(failed).getByText(/verdict must be exactly/i)).toBeTruthy();
    expect(within(failed).queryByTestId('verdict-judge-b')).toBeNull();
    expect(screen.getByTestId('verdict-judge-a')).toBeTruthy();
  });

  it('shows a stored failure prefix only once', async () => {
    const run = makeRun({
      agents: [
        makeAgent('jon-snow', {
          status: 'FAILED',
          attempts: [
            makeAttempt({
              status: 'FAILED',
              result: null,
              failureSummary: 'Failed: the answer did not follow the required format.',
            }),
          ],
        }),
        makeAgent('tyrion-lannister'),
        makeAgent('daenerys-targaryen'),
        makeAgent('grey-worm'),
        makeAgent('judge-a'),
        makeAgent('judge-b'),
        makeAgent('judge-c'),
      ],
    });
    installFetch(() => jsonResponse(run));
    renderAt(`/runs/${RUN_ID}`);

    const card = await screen.findByTestId('advocate-card-jon-snow');
    const message = within(card).getByText(/the answer did not follow the required format/i);
    expect((message.textContent?.match(/Failed:/g) ?? []).length).toBe(1);
  });

  it('links failed advocates and failed judges from notices near the top', async () => {
    const failedAttempt = makeAttempt({
      status: 'FAILED',
      result: null,
      failureSummary: 'The provider returned an error.',
    });
    const run = makeRun({
      agents: [
        makeAgent('jon-snow', { status: 'FAILED', canRetry: true, attempts: [failedAttempt] }),
        makeAgent('tyrion-lannister'),
        makeAgent('daenerys-targaryen'),
        makeAgent('grey-worm'),
        makeAgent('judge-a'),
        makeAgent('judge-b', { status: 'FAILED', canRetry: true, attempts: [failedAttempt] }),
        makeAgent('judge-c'),
      ],
    });
    installFetch(() => jsonResponse(run));
    renderAt(`/runs/${RUN_ID}`);

    const advocateLink = await screen.findByRole('link', { name: 'Jon Snow' });
    expect(advocateLink.getAttribute('href')).toBe('#advocate-jon-snow');
    const judgeLink = screen.getByRole('link', { name: 'Judge B — Harm and Liberty' });
    expect(judgeLink.getAttribute('href')).toBe('#judge-judge-b');

    expect(document.getElementById('advocate-jon-snow')).toBe(
      screen.getByTestId('advocate-card-jon-snow'),
    );
    expect(document.getElementById('judge-judge-b')).toBe(
      screen.getByTestId('judge-section-judge-b'),
    );

    const progress = screen.getByTestId('agent-progress');
    expect(
      judgeLink.compareDocumentPosition(progress) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('keeps earlier failed attempts visible after a retry succeeds', async () => {
    const run = makeRun({
      agents: [
        makeAgent('jon-snow', {
          status: 'COMPLETED',
          attempts: [
            makeAttempt({
              id: 'first',
              attemptNumber: 1,
              status: 'FAILED',
              result: null,
              failureCode: 'PROVIDER_ERROR',
              failureSummary: 'The provider returned an error.',
              brokenRules: ['points must contain exactly 3 items (received 2).'],
            }),
            makeAttempt({
              id: 'second',
              attemptNumber: 2,
              retryOfAttemptId: 'first',
              status: 'COMPLETED',
              result: makeAdvocateResult('Jon Snow'),
            }),
          ],
        }),
        makeAgent('tyrion-lannister'),
        makeAgent('daenerys-targaryen'),
        makeAgent('grey-worm'),
        makeAgent('judge-a'),
        makeAgent('judge-b'),
        makeAgent('judge-c'),
      ],
    });
    installFetch(() => jsonResponse(run));
    renderAt(`/runs/${RUN_ID}`);

    const card = await screen.findByTestId('advocate-card-jon-snow');
    expect(within(card).getByText('Jon Snow first point.')).toBeTruthy();
    expect(within(card).getByText(/attempt 1/i)).toBeTruthy();
    expect(within(card).getByText(/provider returned an error/i)).toBeTruthy();
    expect(within(card).getByText(/points must contain exactly 3 items/i)).toBeTruthy();
  });

  it('says the judges cannot start until all four advocates succeed', async () => {
    const run = makeRun({
      agents: [
        makeAgent('jon-snow'),
        makeAgent('tyrion-lannister'),
        makeAgent('daenerys-targaryen'),
        makeAgent('grey-worm', {
          status: 'FAILED',
          canRetry: true,
          attempts: [
            makeAttempt({
              status: 'FAILED',
              result: null,
              failureSummary: 'The provider returned an error.',
            }),
          ],
        }),
        makeAgent('judge-a'),
        makeAgent('judge-b'),
        makeAgent('judge-c'),
      ],
    });
    installFetch(() => jsonResponse(run));
    renderAt(`/runs/${RUN_ID}`);

    expect(
      await screen.findByText(/judges cannot start until all four advocates succeed/i),
    ).toBeTruthy();
  });

  it('shows Retry only when canRetry is true and explains the refusal otherwise', async () => {
    const failedAttempt = makeAttempt({
      status: 'FAILED',
      result: null,
      failureSummary: 'The provider returned an error.',
    });
    const run = makeRun({
      agents: [
        makeAgent('jon-snow'),
        makeAgent('tyrion-lannister', {
          status: 'FAILED',
          canRetry: true,
          attempts: [failedAttempt],
        }),
        makeAgent('daenerys-targaryen', {
          status: 'FAILED',
          canRetry: false,
          attempts: [failedAttempt],
        }),
        makeAgent('grey-worm'),
        makeAgent('judge-a'),
        makeAgent('judge-b'),
        makeAgent('judge-c'),
      ],
    });
    installFetch(() => jsonResponse(run));
    renderAt(`/runs/${RUN_ID}`);

    const retryable = await screen.findByTestId('advocate-card-tyrion-lannister');
    expect(within(retryable).getByRole('button', { name: /retry/i })).toBeTruthy();
    const refused = screen.getByTestId('advocate-card-daenerys-targaryen');
    expect(within(refused).queryByRole('button', { name: /retry/i })).toBeNull();
    expect(within(refused).getByText(/retry is not available now/i)).toBeTruthy();
  });

  it('clearly says when a run has stopped incomplete', async () => {
    const run = makeRun({
      active: false,
      completedAt: null,
      agents: [
        makeAgent('jon-snow', {
          status: 'FAILED',
          attempts: [
            makeAttempt({
              status: 'FAILED',
              result: null,
              failureSummary: 'The provider returned an error.',
            }),
          ],
        }),
        makeAgent('tyrion-lannister'),
        makeAgent('daenerys-targaryen'),
        makeAgent('grey-worm'),
        makeAgent('judge-a'),
        makeAgent('judge-b'),
        makeAgent('judge-c'),
      ],
    });
    installFetch(() => jsonResponse(run));
    renderAt(`/runs/${RUN_ID}`);

    expect(await screen.findByText(/stopped incomplete/i)).toBeTruthy();
  });

  it('ends with a statement that the three judgments are independent and the user decides', async () => {
    const run = makeCompletedRun();
    installFetch(() => jsonResponse(run));
    renderAt(`/runs/${RUN_ID}`);

    await screen.findByRole('heading', { level: 1, name: run.chargeSheet.question });
    expect(screen.getByText(/three independent judgments/i)).toBeTruthy();
    expect(screen.getByText(/final decision belongs to you/i)).toBeTruthy();
  });

  it('shows a not-found state for a missing trial', async () => {
    installFetch(() =>
      jsonResponse({ error: { code: 'NOT_FOUND', message: 'The run was not found.' } }, 404),
    );
    renderAt(`/runs/${RUN_ID}`);

    expect(await screen.findByRole('heading', { name: /trial not found/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /review the case/i })).toBeTruthy();
  });

  it('stops polling once the run is no longer active', async () => {
    const run = makeRun({ active: false, completedAt: '2026-12-23T10:05:00.000Z', stage: 'COMPLETED' });
    const fetchMock = installFetch(() => jsonResponse(run));
    renderAt(`/runs/${RUN_ID}`, { pollIntervalMs: 20 });

    await screen.findByRole('heading', { level: 1, name: run.chargeSheet.question });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the last state, reports a lost connection and keeps trying after a failed fetch', async () => {
    const run = makeRun({
      active: true,
      agents: [
        makeAgent('jon-snow', {
          status: 'COMPLETED',
          attempts: [
            makeAttempt({ status: 'COMPLETED', result: makeAdvocateResult('Jon Snow') }),
          ],
        }),
        makeAgent('tyrion-lannister'),
        makeAgent('daenerys-targaryen'),
        makeAgent('grey-worm'),
        makeAgent('judge-a'),
        makeAgent('judge-b'),
        makeAgent('judge-c'),
      ],
    });
    let healthy = true;
    let calls = 0;
    installFetch(() => {
      calls += 1;
      if (!healthy) throw new TypeError('Failed to fetch');
      return jsonResponse(run);
    });
    renderAt(`/runs/${RUN_ID}`, { pollIntervalMs: 30 });

    await screen.findByText('Jon Snow first point.');
    healthy = false;
    expect(await screen.findByText(/connection lost/i)).toBeTruthy();
    expect(screen.getByText('Jon Snow first point.')).toBeTruthy();
    const callsWhenLost = calls;
    await waitFor(() => expect(calls).toBeGreaterThan(callsWhenLost + 1));
    healthy = true;
    await waitFor(() => expect(screen.queryByText(/connection lost/i)).toBeNull());
  });

  it('resumes polling after a retry on a stopped run', async () => {
    const failedAttempt = makeAttempt({
      id: 'failed-attempt',
      status: 'FAILED',
      result: null,
      failureSummary: 'The provider returned an error.',
    });
    const stopped = makeRun({
      active: false,
      agents: [
        makeAgent('jon-snow', { status: 'FAILED', canRetry: true, attempts: [failedAttempt] }),
        makeAgent('tyrion-lannister'),
        makeAgent('daenerys-targaryen'),
        makeAgent('grey-worm'),
        makeAgent('judge-a'),
        makeAgent('judge-b'),
        makeAgent('judge-c'),
      ],
    });
    const resumed = makeRun({
      ...stopped,
      active: true,
      agents: stopped.agents.map((agent) =>
        agent.id === 'jon-snow' ? { ...agent, status: 'RUNNING', canRetry: false } : agent,
      ),
    });
    let runCalls = 0;
    let retries = 0;
    installFetch((url, init) => {
      if (url === `/api/runs/${RUN_ID}`) {
        runCalls += 1;
        return jsonResponse(runCalls === 1 ? stopped : resumed);
      }
      if (url === '/api/attempts/failed-attempt/retry' && init.method === 'POST') {
        retries += 1;
        return jsonResponse(
          { attempt: makeAttempt({ id: 'new-attempt', status: 'PENDING', result: null }) },
          202,
        );
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
    });
    const user = userEvent.setup();
    renderAt(`/runs/${RUN_ID}`, { pollIntervalMs: 20 });

    const card = await screen.findByTestId('advocate-card-jon-snow');
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(runCalls).toBe(1);

    await user.click(within(card).getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(retries).toBe(1));
    await waitFor(() => expect(runCalls).toBeGreaterThan(1));
  });

  it('explains that a first load can take about a minute when it is slow', async () => {
    const run = makeRun({ active: false, completedAt: '2026-12-23T10:05:00.000Z', stage: 'COMPLETED' });
    installFetch(
      () =>
        new Promise<Response>((resolve) => {
          setTimeout(() => resolve(jsonResponse(run)), 150);
        }),
    );
    renderAt(`/runs/${RUN_ID}`, { slowAfterMs: 20 });

    expect(await screen.findByText(/can take about a minute/i)).toBeTruthy();
    expect(await screen.findByRole('heading', { level: 1, name: run.chargeSheet.question })).toBeTruthy();
  });
});
