# Context for the coding agent

Read this file before every task. `SPECIFICATION.md` says what to build. This file says how to work here.

## The project in short

Tribunal is a web application. A user submits a charge sheet, four advocate agents argue it, three judge agents rule on it, and the user sees three separate verdicts.

Current state: the stack and build plan are approved in `docs/PLAN.md`. Step 0 (plan and records only) has been done; no application code exists yet. Only build steps 0–2 are targeted before the 22 December 2026, 12:00 checkpoint.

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

The stack is approved. These commands are planned and will be wired in build step 1; update this list if the scaffold uses different names:

- Install: `npm install`
- Dev: `npm run dev`
- Typecheck: `npm run typecheck`
- Test: `npm test` (simulated model only; never live OpenRouter calls)
- Build: `npm run build`
- Database migrations: `npm run db:migrate`
- Deploy: Render auto-deploy from the public GitHub repository; set server-side `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `DATABASE_URL`, `DAILY_MODEL_CALL_LIMIT` and `MODEL_CALL_TIMEOUT_MS` in Render/Neon as appropriate
