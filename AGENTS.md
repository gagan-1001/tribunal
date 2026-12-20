# Context for the coding agent

Read this file before every task. `SPECIFICATION.md` says what to build. This file says how to work here.

## The project in short

Tribunal is a web application. A user submits a charge sheet, four advocate agents argue it, three judge agents rule on it, and the user sees three separate verdicts.

Current state: the stack and build plan are approved in `docs/PLAN.md`. Steps 0 and 1 are done. Step 1 is complete and deployed on Render Free at https://tribunal-paq5.onrender.com from commit `0a4ba14`; the build command is `npm ci --include=dev && npm run build`, the start command is `npm start`, and the health check path is `/api/health`. The live page and `/api/health` were checked on 2026-12-20 and both returned HTTP 200.

Step 2 is implemented locally (not committed or deployed in this turn): the case asset loader works from source and from the built app, the TRB-JS-001 charge sheet is available as structured defaults, and the server-side charge-sheet validator enforces every field in specification section 4.3 with maximum lengths and structured errors. No screens, API endpoints or database code exist yet, and step 3 has not started. Only build steps 0–2 are targeted before the 22 December 2026, 12:00 checkpoint.

Approved stack: React + Vite + TypeScript frontend; Node.js + Fastify + TypeScript backend on Render Free; Neon Free Postgres; OpenRouter model `z-ai/glm-5.3:free`. Protected limits are in `SPECIFICATION.md`: one active run at a time (a run is active only while it has a `PENDING` or `RUNNING` attempt or is about to start its judge stage; a run stopped with a failed attempt is incomplete, not active, does not block new runs, keeps its failures visible and can be retried later; a retry is refused while another run is active), configurable daily model-call limit (default 42), 180-second configurable per-call timeout, and charge-sheet maximum lengths.

## Sources, in order of authority

1. `docs/case/`: case facts, profiles and required output formats. Do not reword these files.
2. `SPECIFICATION.md`: required behaviour and acceptance criteria.
3. `docs/DECISIONS.md`: choices already made.
4. `docs/PLAN.md`: approved build plan, stack, limits, schedule and build steps.

If two sources conflict, or something is missing, stop and ask. Do not fill the gap with an assumption. Stop and ask before choosing a different model, or if Render or Neon asks for payment.

## Rules that must never be broken

- Each advocate receives only the charge sheet, its own profile, the evidence rules and the output format.
- Each judge receives only the charge sheet, all four valid arguments, its own profile and the output format. A judge never receives anything from another judge.
- No judge starts until all four advocate results are valid.
- Verdicts are never merged, counted, averaged or ranked, in the interface or in the data.
- A failure is stored and shown as a failure. Never use a default verdict, a blank result or invented text in its place.
- A retry is a new attempt. The failed attempt stays on record.
- API keys stay on the server, in environment variables. Never commit one, log one or send one to the browser.

## How to work

- Plan first. Do not edit files until the plan has been approved.
- Keep each task small enough to review in one sitting.
- Do only what the task asks. Suggest extra features or controls; do not add them.
- Keep profiles, prompt construction, the model client, workflow, validation, storage and interface in separate modules.
- Write a test for each rule above that your change touches. Tests use simulated model answers, never live calls, because the free quota is small.
- Run the tests and report the real result, including failures.

## Records

- The student commits before every agent run. If there are uncommitted changes when you start, say so and stop.
- Commit messages say what changed and why.
- After each task, add an entry to `docs/AUDIT_LOG.md`. Add any new choice and its reason to `docs/DECISIONS.md`.
- Update this file when the stack, commands or conventions change.

## Commands

Node.js `24.22.1` is pinned in `package.json`. Run commands from the repository root:

- Install: `npm install`
- Dev: `npm run dev` (Fastify on `PORT` default `3000`; Vite on `http://localhost:5173` proxying `/api` to Fastify)
- Typecheck: `npm run typecheck`
- Test: `npm test` (simulated data only; never live OpenRouter calls)
- Build: `npm run build` (frontend to `dist/web`, server to `dist/server`; copies `docs/case` to `dist/server/case-assets` for the built app)
- Start built app: `npm start` (serves `dist/web` from `dist/server/index.js`, listens on `0.0.0.0` and `PORT` default `3000`)
- Database migrations: `npm run db:migrate` (to be added in build step 3)
- Deploy: deployed on Render Free at https://tribunal-paq5.onrender.com (health check path `/api/health`; build command `npm ci --include=dev && npm run build`; start command `npm start`; Render auto-deploys from the public GitHub repository). Set server-side `PORT`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `DATABASE_URL`, `DAILY_MODEL_CALL_LIMIT` and `MODEL_CALL_TIMEOUT_MS` in Render/Neon as appropriate. `DATABASE_URL` is optional until step 3 and `OPENROUTER_API_KEY` is optional until step 6; invalid values stop startup without printing values.
