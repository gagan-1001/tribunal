Read AGENTS.md, docs/LESSONS.md, SPECIFICATION.md sections 4, 7, 9 and 12, and build step 9 in docs/PLAN.md. Implement only build step 9: the HTTP API that connects the existing workflow to the website. No screens and no new dependencies.

This prompt is the approved plan. If something conflicts with the specification or is unclear, stop and ask. Do not edit migration 0001.

Endpoints, with request and response types shared by the server and the web app:
- GET /api/case: the prefilled charge sheet, maximum lengths, the exact public and confidentiality notice, and the four advocates and three judges in fixed order (name, side or philosophical basis).
- POST /api/runs: start a run and return 202 with the run ID straight away. Invalid charge sheet: 400 listing every faulty field and message. Another active run: 409 with a clear message and that run's ID. Daily limit: 429 with a clear message. A refusal saves nothing.
- GET /api/runs/:id: the stored state: charge sheet, stage, whether it is active, completion time, and all seven agents in fixed order, including ones not started. For each agent give its status, full attempt history (attempt number, times, failure code, plain summary, broken rules), whether it can be retried, and the validated result only when COMPLETED.
- POST /api/attempts/:id/retry: 202 with the new attempt, or a clear 404, 409 or 429.
- GET /api/attempts/:id: the audit view: exact stored input, raw answer, metadata and failure details.
- Keep GET /api/health.

Rules:
- Never return a majority, count, winner, ranking or combined verdict, and never present a failed agent as having a verdict.
- Never return keys, database details, stack traces or internal errors. Unexpected errors give a safe 500 and a safe log line. Malformed JSON, a wrong content type and an oversized body give a clear 4xx. A malformed ID gives 404.
- API responses use Cache-Control: no-store. Do not enable cross-origin access.
- Unknown /api paths return JSON 404. Other GET paths without a file extension serve index.html, so reloading a run's page works.
- createApp receives the workflow and database as parameters, so tests can use the simulated client and PGlite.

Development helper: add "npm run dev:simulated", which starts the real API and web app with an in-memory PGlite database and the simulated client. Answers arrive after realistic short delays. Use an option to choose a scenario: all succeed (with differing verdicts), one advocate fails then succeeds on retry, one judge fails then succeeds on retry, all advocates fail, daily limit reached. It shows clearly that answers are simulated, never reads .env, never calls OpenRouter or Neon, and is never part of the production build.

Tests first, from the specification:
- Every endpoint and every status code above, over HTTP using the simulated client.
- Refusals save nothing; reading a run again returns the stored state; completed attempts cannot be retried; a run with a failed advocate shows the judges as not started.
- Three separate verdicts with no combined field anywhere in the response.
- A fake key and database password never appear in any response or log.
- The production build does not contain PGlite or the simulated client.

Tests sometimes time out when the computer is busy, because many PGlite databases start at once. Set maxWorkers to 4 in vitest.config.ts and report the total time. Do not change any assertion.

Records: save this prompt word for word as docs/prompts/10-api.md. Add the Turn 10 audit entry naming the model you are running on (Tools: Claude Code, Claude Opus 5.6, drafted this prompt). Update docs/DECISIONS.md, README.md and the commands and current state in AGENTS.md, including that steps 7 and 8 are merged.

Run the typecheck, tests and build one after another. Show the real output and git status. Do not commit, never open .env, and make no live calls to OpenRouter or Neon.
