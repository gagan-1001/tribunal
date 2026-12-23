# Decisions

## Made

| Date | Decision | Reason |
|---|---|---|
| 2026-12-20 | The context file is `AGENTS.md` | OpenCode loads this file name automatically |
| 2026-12-20 | The case text is stored as separate files in `docs/case/` | A profile can change without touching anything else, and each agent can be given only its own profile |
| 2026-12-20 | Tests use simulated model answers | One run takes 7 of the 50 free OpenRouter requests allowed per day |
| 2026-12-20 | The approved build plan is `docs/PLAN.md` | Keeps the stack, limits, build order and verification in one reviewed record |
| 2026-12-20 | Frontend is React + Vite + TypeScript; backend is Node.js + Fastify + TypeScript | The UI needs no server rendering, and one long-running TypeScript service handles the workflow and startup recovery |
| 2026-12-20 | Database is Neon Free Postgres | It persists across Render restarts and redeploys, unlike the host's temporary disk, and its free plan is permanent |
| 2026-12-20 | Host is Render Free Web Service | It provides a free public HTTPS URL and a long-running Node process; cold starts are accepted. Stop and ask if payment is requested |
| 2026-12-20 | Model is OpenRouter `z-ai/glm-5.3:free`, configured on the server | It is free today and supports structured output. Stop and ask before choosing another model |
| 2026-12-20 | Advocates run in parallel, then judges run in parallel after the gate | Two waves are faster than seven sequential calls and still use only 7 calls, while independence comes from frozen input snapshots |
| 2026-12-20 | One model call times out after 180 seconds, configurable | Gives a free model time to answer, while a timeout becomes a visible retryable failure |
| 2026-12-20 | Output validation uses OpenRouter JSON Schema plus strict server-side validation, with `factRefs` and separate objection/answer fields | The structure enforces valid fact references and complete answers; semantic relevance remains a prompt and review requirement |
| 2026-12-20 | Charge sheets are immutable per run; editing starts a new charge sheet and run; retries copy the failed attempt's exact input snapshot including model ID | Retry must repeat the same inputs and preserve earlier attempts |
| 2026-12-20 | Public access without login is accepted; the charge-sheet form shows a confidentiality and external-model notice | Runs are public and prompt text is sent to an external model provider |
| 2026-12-20 | Only one run may be active at a time; a run is active only while it has a `PENDING` or `RUNNING` attempt or is about to start its judge stage; a run stopped with a failed attempt is incomplete but not active, does not block new runs, keeps its failures visible and can be retried later; a retry is refused while another run is active | Prevents overlapping runs consuming the free quota without letting one permanent failure lock the whole app |
| 2026-12-20 | Daily model-call limit is configurable, default 42 per UTC day, stored in the database and counting all provider calls including retries and failures | Leaves headroom below OpenRouter's 50 free calls/day and survives restarts |
| 2026-12-20 | Charge-sheet fields and lists have maximum lengths as listed in specification section 4.3 | Bounds input size and rejects over-long submissions with a named field |
| 2026-12-20 | Before the 22 December 2026, 12:00 checkpoint, only build steps 0–2 are targeted | Keeps the checkpoint scope small and gives the remaining build steps time after it |
| 2026-12-20 | One root npm package: React + Vite + TypeScript in `web/`, Fastify + TypeScript in `server/`, tests in `tests/`; build outputs `dist/web` and `dist/server`; Fastify serves `dist/web` | Keeps frontend, backend and tests in one install and one set of commands, while keeping modules separate |
| 2026-12-20 | Node is pinned to `24.22.1` in `package.json` `engines` | Keeps local and Render builds on the same Node version |
| 2026-12-20 | `DATABASE_URL` is optional in step 1 and becomes required in build step 3 (database schema, migrations and repositories) | No step-1 feature uses the database, so the skeleton must start without it; storage becomes active in step 3 |
| 2026-12-20 | `OPENROUTER_API_KEY` is optional in step 1 and becomes required in build step 6 (server-only OpenRouter client) | No step-1 feature calls the model, so the skeleton must start without it; server-only model calls begin in step 6 |
| 2026-12-20 | Environment validation stops startup on invalid values with a message naming the variable and never printing its value; defaults are `PORT=3000`, `OPENROUTER_MODEL=z-ai/glm-5.3:free`, `DAILY_MODEL_CALL_LIMIT=42`, `MODEL_CALL_TIMEOUT_MS=180000`; the server listens on `0.0.0.0` | Render provides `PORT` and requires binding to `0.0.0.0`; failing clearly on bad values prevents silent misconfiguration while keeping secrets out of logs |
| 2026-12-20 | `GET /api/health` returns only `{"status":"ok"}`; the initial page shows the Tribunal name, its one-sentence purpose and loading/success/failure health states | Reports that the server is running without exposing configuration and shows no placeholder arguments or verdicts |
| 2026-12-20 | Build copies `docs/case` to `dist/server/case-assets`; the case loader resolves that bundled copy in the built app and falls back to `docs/case` in development and tests, and rejects paths that leave the case directory | The built server must load case files without depending on the repository's `docs` folder, while development and tests read the authoritative files directly |
| 2026-12-20 | TRB-JS-001 structured defaults live in `server/src/case/trb-js-001.ts`; a test parses `docs/case/charge-sheet.md` independently and compares every field | Keeps the structured defaults and the authoritative case file from drifting apart without changing `docs/case/` |
| 2026-12-20 | Charge-sheet validation reports all issues at once as `{ field, item?, message }` with 1-based item numbers for list items; text is never trimmed or rewritten; length is counted in Unicode code points on untrimmed text; whitespace-only text is treated as empty; unknown fields are rejected; `allowedVerdicts` must contain each of `JUSTIFIED` and `NOT JUSTIFIED` exactly once in either order; non-object input reports field `chargeSheet` | Follows specification section 4.3, names every invalid field and list item with a plain explanation, preserves the user's exact input, and does not impose an order the specification does not state |
| 2026-12-23 | Quality gates are a tracked pre-commit hook at `.githooks/pre-commit` (activated with `git config core.hooksPath .githooks`) and GitHub Actions CI at `.github/workflows/ci.yml`. The hook refuses staged `.env`, credential-shaped OpenRouter keys, database URLs with non-placeholder passwords, and typecheck or test failures, names the file without printing secrets, and warns when unstaged tracked or untracked non-ignored files make checks differ from the commit. CI runs `npm ci --include=dev`, typecheck, tests and build on every push and pull request with Node `24.22.1` and no secrets | Stops credentials and broken checks before commit, verifies every push and pull request, and keeps the workflow secret-free; placeholder-aware matching lets obvious test fakes and `.env.example` pass |

## Open

None.

Stopping conditions requiring the student's answer:

- The approved model is unavailable: stop before choosing another.
- Render or Neon asks for payment: stop and report it.
