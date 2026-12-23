# Tribunal

Tribunal puts one hard decision before a panel of language-model agents. Four advocates argue it, two on each side. Three judges then rule separately, each from a different principle. The verdicts are shown side by side and never combined: the final judgment stays with the user.

It runs in two versions. Version 1 has one model play all seven participants. Version 2 has a different model for each of the seven. The charge sheet, profiles, sequence, prompts and output formats are the same in both.

The first case is TRB-JS-001: was Jon Snow justified in killing Daenerys Targaryen?

**Status, 23 December 2026:** build step 1 is complete and deployed on Render Free at https://tribunal-paq5.onrender.com. Step 2 is committed in `de93f5c`: case asset loading for development and the built app, the TRB-JS-001 charge sheet as structured defaults, and the server-side charge-sheet validator with all specification section 4.3 fields and maximum lengths. No live check of step 2 is recorded. Step 3 (Postgres schema, embedded migrations, typed repositories, PGlite storage tests and the `postgres:18` CI parallel-test setup) is merged and migrated on Neon. Steps 4 and 5 (profiles, prompt builders, output schemas and validators) are merged in `a2d1982`, and step 6 (the server-only OpenRouter client, timeout, simulated client, snapshot builder and probe) in `6d0071a`. Steps 7 and 8 (workflow, retry, active-run and daily-limit guards, judge gate and startup recovery) are merged in `3d66c6e`. Step 9, the HTTP API, shared types and `npm run dev:simulated`, is merged in `1ee8f08`, and the two-version backend is merged in `18ed322`. The step 10 screens (introduction, charge sheet form with version choice, trial record with polling and retries, three separate judge sections and the final user judgment) are implemented on branch `step-10-screens` for review; typecheck, tests and build pass and no commit has been made.

## Live deployment

- Public URL: https://tribunal-paq5.onrender.com
- Health check: https://tribunal-paq5.onrender.com/api/health
- Host: Render Free Web Service, auto-deploying from the public GitHub repository
- Commit deployed as checked on 2026-12-20: `0a4ba14`
- Build command: `npm ci --include=dev && npm run build`
- Start command: `npm start`
- Health check path: `/api/health`

The live page and `/api/health` were checked on 2026-12-20 and both returned HTTP 200.

## HTTP API

| Endpoint | What it does |
|---|---|
| `GET /api/case` | The prefilled TRB-JS-001 charge sheet, maximum lengths, the public/confidentiality notice, the four advocates and three judges in fixed order, and both versions with their description and each participant's model |
| `POST /api/runs` | Start a run with `{ "version": 1 or 2, "chargeSheet": {...} }`; `202` with the run ID, `400` naming an invalid version or every faulty charge-sheet field, `409` with the active run's ID, or `429` at the daily limit. A refusal saves nothing |
| `GET /api/runs` | The 20 newest runs with ID, version, title, stage, active flag and times. It contains no verdicts, so a version 1 and a version 2 trial can be found and compared |
| `GET /api/runs/:id` | The stored run: version, charge sheet, stage, active flag, completion time and all seven agents in fixed order with their full attempt history, including the model requested and the model the provider reported using. A validated result appears only for a COMPLETED attempt |
| `POST /api/attempts/:id/retry` | Retry the latest failed attempt as a new attempt with the same input; `202`, or a clear `404`, `409` or `429` |
| `GET /api/attempts/:id` | The audit view: exact stored input, raw answer, provider metadata and failure details |
| `GET /api/health` | `{"status":"ok"}` |

The request and response types live in [shared/api.d.ts](shared/api.d.ts) and are used by both server and web app. API responses use `Cache-Control: no-store`; no cross-origin access is enabled. There is no endpoint that returns a majority, count, winner or combined verdict.

## Commands

Requires Node.js `24.22.1` (pinned in `package.json`). Run commands from the repository root.

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm run dev` | Start Fastify with reload on `http://localhost:3000` (or `PORT`) and Vite on `http://localhost:5173`; Vite proxies `/api` to Fastify |
| `npm run dev:simulated -- --scenario <name>` | Start the real API and web app with in-memory PGlite and generated scripted answers (no `.env`, no OpenRouter, no Neon). Answers are available for every run and differ by agent and version. Scenarios: `all-succeed`, `advocate-retry`, `judge-retry`, `all-advocates-fail`, `daily-limit` |
| `npm run model:probe -- <agent> [--version 1\|2]` | One live OpenRouter call for one participant, using version 1's `OPENROUTER_MODEL` (the default) or version 2's model for that participant. It prints the raw answer, validation result, model used, tokens and duration. It is a test, never a Tribunal result, and is not run unless the student asks |
| `npm run typecheck` | Type-check server, tests and frontend |
| `npm test` | Run tests with PGlite and simulated data only; never calls OpenRouter or reads `.env`. True-parallel Postgres tests skip locally unless `TEST_DATABASE_URL` is set |
| `npm run db:migrate` | Apply embedded database migrations to `DATABASE_URL` (loads `.env` when present; never commit `.env`) |
| `npm run build` | Build the frontend to `dist/web` and the server to `dist/server`; also copies `docs/case` to `dist/server/case-assets` |
| `npm start` | Serve the built frontend and API from `dist/server/index.js` on `0.0.0.0` and `PORT` (default `3000`) |

Copy `.env.example` to `.env` only if you need overrides. Never commit `.env`.

## Environment

`PORT`, `OPENROUTER_MODEL` (default `z-ai/glm-5.3`), `DAILY_MODEL_CALL_LIMIT` and `MODEL_CALL_TIMEOUT_MS` have defaults. `DATABASE_URL` and `OPENROUTER_API_KEY` are required to start the server (as of build steps 3 and 6). Version 2's models are fixed in [server/src/model/participants.ts](server/src/model/participants.ts). See [docs/DECISIONS.md](docs/DECISIONS.md).

Invalid environment values stop startup with a message naming the variable. Error messages never print raw values or secrets. `GET /api/health` returns only `{"status":"ok"}` and exposes no configuration.

## Database and tests

The default `npm test` run uses in-process PGlite and does not read `.env`, connect to `DATABASE_URL`, or call OpenRouter. The web component tests run in jsdom with `@testing-library/react` and `@testing-library/user-event`; those are dev-only dependencies and add nothing to the browser bundle. Migrations are embedded in `server/src/storage/migrations.ts` and run under a transaction-level advisory lock, so `npm run db:migrate` can be run again safely.

The true-parallel locking checks in `tests/storage-postgres-parallel.test.ts` use real `pg` connections through `TEST_DATABASE_URL`. The URL must point to `localhost` or `127.0.0.1`; the suite never falls back to `DATABASE_URL`. It visibly skips when `TEST_DATABASE_URL` is unset locally and fails in CI when missing. GitHub Actions supplies a `postgres:18` service container.

To run the parallel checks locally against a disposable PostgreSQL 18 container (PowerShell on Windows):

```powershell
docker run --rm --name tribunal-test-pg -e POSTGRES_USER=tribunal_test -e POSTGRES_PASSWORD=placeholder_test_password -e POSTGRES_DB=tribunal_test -p 5432:5432 -d postgres:18
$env:TEST_DATABASE_URL = 'postgres://tribunal_test:placeholder_test_password@localhost:5432/tribunal_test'
npm test
Remove-Item Env:TEST_DATABASE_URL
docker stop tribunal-test-pg
```

Use `export TEST_DATABASE_URL=...` instead of the `$env:` line on shells other than PowerShell.

## Where to find things

| File | What it holds |
|---|---|
| [SPECIFICATION.md](SPECIFICATION.md) | What the Tribunal must do, and how each requirement is checked |
| [AGENTS.md](AGENTS.md) | The context file OpenCode reads at the start of every session |
| [docs/PLAN.md](docs/PLAN.md) | Approved stack, limits, build order and verification |
| [docs/case/](docs/case/) | The charge sheet, advocate profiles and judge profiles, from the course's case asset pack |
| [shared/api.d.ts](shared/api.d.ts) | HTTP request and response types shared by the server and the web app |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Decisions made, with reasons, and decisions still open |
| [docs/AUDIT_LOG.md](docs/AUDIT_LOG.md) | Each turn of work: intent, context, plan, changes and checks |
| [docs/prompts/](docs/prompts/) | The instructions given to OpenCode |

Course project for Agentic Software Engineering, Plaksha University.
