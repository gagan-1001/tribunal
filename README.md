# Tribunal

Tribunal puts one hard decision before a panel of language-model agents. Four advocates argue it, two on each side. Three judges then rule separately, each from a different principle. The verdicts are shown side by side and never combined: the final judgment stays with the user.

The first case is TRB-JS-001: was Jon Snow justified in killing Daenerys Targaryen?

**Status, 23 December 2026:** build step 1 is complete and deployed on Render Free at https://tribunal-paq5.onrender.com. Step 2 is committed in `de93f5c`: case asset loading for development and the built app, the TRB-JS-001 charge sheet as structured defaults, and the server-side charge-sheet validator with all specification section 4.3 fields and maximum lengths. No live check of step 2 is recorded. Build step 3 is implemented locally on branch `step-3-database` for review: Postgres schema, embedded migrations, typed repositories, PGlite storage tests and the `postgres:18` CI parallel-test setup. No screens, API endpoints, model client or workflow have been added yet, and step 4 has not started.

## Live deployment

- Public URL: https://tribunal-paq5.onrender.com
- Health check: https://tribunal-paq5.onrender.com/api/health
- Host: Render Free Web Service, auto-deploying from the public GitHub repository
- Commit deployed as checked on 2026-12-20: `0a4ba14`
- Build command: `npm ci --include=dev && npm run build`
- Start command: `npm start`
- Health check path: `/api/health`

The live page and `/api/health` were checked on 2026-12-20 and both returned HTTP 200.

## Commands

Requires Node.js `24.22.1` (pinned in `package.json`). Run commands from the repository root.

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm run dev` | Start Fastify with reload on `http://localhost:3000` (or `PORT`) and Vite on `http://localhost:5173`; Vite proxies `/api` to Fastify |
| `npm run typecheck` | Type-check server, tests and frontend |
| `npm test` | Run tests with PGlite and simulated data only; never calls OpenRouter or reads `.env`. True-parallel Postgres tests skip locally unless `TEST_DATABASE_URL` is set |
| `npm run db:migrate` | Apply embedded database migrations to `DATABASE_URL` (loads `.env` when present; never commit `.env`) |
| `npm run build` | Build the frontend to `dist/web` and the server to `dist/server`; also copies `docs/case` to `dist/server/case-assets` |
| `npm start` | Serve the built frontend and API from `dist/server/index.js` on `0.0.0.0` and `PORT` (default `3000`) |

Copy `.env.example` to `.env` only if you need overrides. Never commit `.env`.

## Environment

`PORT`, `OPENROUTER_MODEL`, `DAILY_MODEL_CALL_LIMIT` and `MODEL_CALL_TIMEOUT_MS` have defaults. `DATABASE_URL` is required to start the server as of build step 3. `OPENROUTER_API_KEY` remains optional until build step 6. See [docs/DECISIONS.md](docs/DECISIONS.md).

Invalid environment values stop startup with a message naming the variable. Error messages never print raw values or secrets. `GET /api/health` returns only `{"status":"ok"}` and exposes no configuration.

## Database and tests

The default `npm test` run uses in-process PGlite and does not read `.env`, connect to `DATABASE_URL`, or call OpenRouter. Migrations are embedded in `server/src/storage/migrations.ts` and run under a transaction-level advisory lock, so `npm run db:migrate` can be run again safely.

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
| [docs/DECISIONS.md](docs/DECISIONS.md) | Decisions made, with reasons, and decisions still open |
| [docs/AUDIT_LOG.md](docs/AUDIT_LOG.md) | Each turn of work: intent, context, plan, changes and checks |
| [docs/prompts/](docs/prompts/) | The instructions given to OpenCode |

Course project for Agentic Software Engineering, Plaksha University.
