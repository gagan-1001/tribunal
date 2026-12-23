# Context for the coding agent

Read this file before every task. `SPECIFICATION.md` says what to build; this file says how to work here. Read `docs/LESSONS.md` before starting.

## Project and current state

Tribunal is a web application: a user submits a charge sheet, four advocate agents argue it, three judge agents rule separately, and the user sees three separate verdicts.

Current state: the stack and build plan are approved in `docs/PLAN.md`. Steps 0 and 1 are done. Step 1 is deployed on Render Free at https://tribunal-paq5.onrender.com from commit `0a4ba14`; its build command is `npm ci --include=dev && npm run build`, its start command is `npm start`, and its health check is `/api/health`. The live page and `/api/health` returned HTTP 200 on 2026-12-20. Step 2 is implemented, tested and committed in `de93f5c` (pushed to `main`): case asset loading from source and the built app, TRB-JS-001 structured defaults, and the server-side charge-sheet validator with specification section 4.3 fields and maximum lengths. No live check of step 2 is recorded. Step 3 (database schema, embedded migrations, typed repositories, PGlite storage tests and CI `postgres:18` parallel-test setup) is merged to `main`, and its migration has been applied to Neon. Steps 4 and 5 (profile loading, prompt builders, output schemas and output validators) are merged to `main` in `a2d1982`. Step 6 (server-only OpenRouter client, whole-call timeout, simulated client, input snapshot builder and manual model probe) is merged to `main` in `6d0071a`. Steps 7 and 8 (advocate and judge workflow, retry, one-active-run and daily-call-limit guards, the judge gate, startup recovery and workflow wiring in `server/src/index.ts`) are merged to `main` in `3d66c6e`. Step 9 (the HTTP API for submission, run state, retry and attempt audit, shared request/response types in `shared/api.d.ts`, static serving with an app-shell fallback, and `npm run dev:simulated`) is merged to `main` in `1ee8f08`. The two-version backend (migration `0002_run_version`, per-participant models, `{ version, chargeSheet }` submission, the run list, the provider-safe answer schema and the step 9 review fixes) is merged to `main` in `18ed322`. Step 10 screens (introduction, charge sheet form with version choice, trial record with polling, retries, three separate judge sections and the final user judgment) are implemented on branch `step-10-screens` for review: typecheck, tests and build pass and no commit has been made. The pre-commit hook and GitHub Actions workflow are the quality gates.

Approved stack: React + Vite + TypeScript frontend, Node.js + Fastify + TypeScript backend on Render Free, Neon Free Postgres, and server-side OpenRouter models in two versions: version 1 uses `OPENROUTER_MODEL` (default `z-ai/glm-5.3`) for all seven participants; version 2 uses seven different models listed in `server/src/model/participants.ts`.

Protected limits and build order are recorded in `SPECIFICATION.md` and `docs/PLAN.md`; do not relax them.

## Sources, in order of authority

1. `docs/case/`: case facts, profiles and required output formats. Do not reword these files.
2. `SPECIFICATION.md`: required behaviour and acceptance criteria.
3. `docs/DECISIONS.md`: choices already made.
4. `docs/PLAN.md`: approved build plan, stack, limits, schedule and build steps.

If two sources conflict, or something is missing, stop and ask; do not fill the gap with an assumption. Stop and ask before changing the model, if the approved model is unavailable, or if Render or Neon asks for payment.

## Rules that must never be broken

- Each advocate receives only the charge sheet, its own profile, the evidence rules and the output format — keeps each role independent and blind to opponents and judges.
- Each judge receives only the charge sheet, all four valid advocate arguments, its own profile and the output format; a judge never receives anything from another judge — protects the independence of each verdict.
- No judge starts until all four advocate results are valid — a ruling must not be built on an incomplete or failed record.
- Verdicts are never merged, counted, averaged or ranked, in the interface or in the data — the user makes the final judgment and each judge stays separate.
- A failure is stored and shown as a failure; never use a default verdict, a blank result or invented text in its place — a substitute would misrepresent what the model produced.
- A retry is a new attempt; the failed attempt stays on record — history and auditability must survive retries.
- API keys stay on the server, in environment variables; never commit one, log one or send one to the browser — the app is public and leaks cannot be undone.

## How to work

- Plan first; do not edit files until the plan has been approved — the student reviews the change before it is made.
- Keep each task small enough to review in one sitting — small diffs are easier to check and correct.
- Do only what the task asks; suggest extra features or controls, do not add them — scope creep makes review and verification harder.
- Record a new idea that arrives mid-task instead of building it — the current task keeps its approved scope.
- Use one branch per build step — each step stays isolated for review and deployment.
- Write tests from the specification before the code — tests must check the required behaviour, not merely confirm what was built.
- Never change a test just to make it pass — a failing test must expose a real defect unless the approved specification itself changes.
- Keep profiles, prompt construction, the model client, workflow, validation, storage and interface in separate modules — isolation is easier to test and enforce at module boundaries.
- Write a test for each rule above that your change touches; tests use simulated model answers, never live calls — the free quota is small and tests must be deterministic.
- Run the tests and report the real result, including failures — the student needs the actual state, not a summary that hides problems.
- Apply the rules in `docs/LESSONS.md`, and add a lesson only after a failure is recorded in the audit log — lessons should prevent repeated defects.

## Records

- The student commits before every agent run; if there are uncommitted changes when you start, say so and stop — work begins from a known committed state.
- Commit messages say what changed and why — history should explain decisions, not just file names.
- After each task, add an entry to `docs/AUDIT_LOG.md` and any new choice and reason to `docs/DECISIONS.md` — the project keeps a traceable record.
- Update this file when the stack, commands or conventions change — future agent runs need accurate context.

## Commands

Node.js `24.22.1` is pinned in `package.json`. Run commands from the repository root:

- Install: `npm install`
- Dev: `npm run dev` (Fastify on `PORT` default `3000`; Vite on `http://localhost:5173` proxying `/api` to Fastify)
- Simulated dev: `npm run dev:simulated -- --scenario <name>` (the real API and web app with in-memory PGlite and scripted answers, no `.env`, no OpenRouter or Neon; scenarios: `all-succeed`, `advocate-retry`, `judge-retry`, `all-advocates-fail`, `daily-limit`; development only, never in the production build)
- Typecheck: `npm run typecheck`
- Test: `npm test` (default PGlite and simulated data only; includes the web component tests in jsdom with `@testing-library/react` and `@testing-library/user-event`; never reads `.env` or calls OpenRouter; true-parallel Postgres suite visibly skips locally unless `TEST_DATABASE_URL` is set, and fails in CI if missing)
- Build: `npm run build` (outputs `dist/web` and `dist/server`, with case assets copied to `dist/server/case-assets`)
- Start built app: `npm start` (serves `dist/web` from `dist/server/index.js` on `0.0.0.0`, `PORT` default `3000`; requires `DATABASE_URL` and `OPENROUTER_API_KEY`)
- Model probe: `npm run model:probe -- <agent> [--version 1|2]` (one live OpenRouter call for one advocate or judge ID, using version 1's `OPENROUTER_MODEL` by default or version 2's model for that participant; prints the raw answer, validation result, model used, tokens and duration; a test only, never a Tribunal result; needs `OPENROUTER_API_KEY` and never uses the database. Do not run it unless the student asks)
- Enable quality gates once per clone: `git config core.hooksPath .githooks` (pre-commit scans staged secrets, `.env` and runs typecheck and tests)
- Database migrations: `npm run db:migrate` (transactional, advisory-locked embedded migrations; reads `.env` if present and connects to `DATABASE_URL`, so run only when intentionally migrating; never in tests)
- CI: GitHub Actions runs `npm ci --include=dev`, typecheck, tests with a `postgres:18` service container and `TEST_DATABASE_URL`, and build on every push and pull request, with no secrets
- Deploy: Render Free auto-deploys the public GitHub repository; build and start commands are in "Project and current state" in this file, and environment variables are listed in `.env.example`
