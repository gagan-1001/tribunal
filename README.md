# Tribunal

Tribunal is a web application that puts one hard decision before a panel of language-model agents. Four advocates argue the charge sheet, two on each side. Three judges then rule separately, each from a different principle, and the three verdicts are shown side by side, never combined into one conclusion. The final judgment stays with the user.

The first case is TRB-JS-001: was Jon Snow justified in killing Daenerys Targaryen on purpose? It is judged by what he knew at that moment and by what he could sensibly expect to happen next, using the HBO series up to Season 8, Episode 6, "The Iron Throne."

## Live app

**https://tribunal-paq5.onrender.com**

The app runs on Render Free, which sleeps after inactivity: **the first load may take about a minute**. The health endpoint is https://tribunal-paq5.onrender.com/api/health.

## How to try it

1. Open the live link and wait for the page (about a minute on the first load).
2. The charge sheet is prefilled with TRB-JS-001. Review it, edit any field, or keep it as it is.
3. Choose version 1 or version 2 and press Start.
4. Watch the four advocates. The three judges start only after all four arguments are valid.
5. Read the four arguments, then each judge's separate verdict. Tribunal does not say which judge is right.

No login is needed. Runs are public and the charge-sheet text is sent to an external model provider, so do not enter personal or confidential information. One run may be active at a time, and a daily model-call limit (default 42 calls per UTC day) can refuse a new run. A failed agent shows a plain message and a Retry action.

## Two versions

Both versions use the same charge sheet, profiles, sequence, prompts and output formats. They differ only in which model plays each participant.

| Participant | Role | Version 1 | Version 2 |
|---|---|---|---|
| Jon Snow | Advocate, Defense | `OPENROUTER_MODEL` | `z-ai/glm-5.3` |
| Tyrion Lannister | Advocate, Defense | `OPENROUTER_MODEL` | `google/gemini-3.1-flash-lite` |
| Daenerys Targaryen | Advocate, Prosecution | `OPENROUTER_MODEL` | `mistralai/mistral-large-2512` |
| Grey Worm | Advocate, Prosecution | `OPENROUTER_MODEL` | `openai/gpt-oss-120b` |
| Judge A (Duty and Right) | Judge | `OPENROUTER_MODEL` | `deepseek/deepseek-v4-pro` |
| Judge B (Harm and Liberty) | Judge | `OPENROUTER_MODEL` | `qwen/qwen3.7-plus` |
| Judge C (Power and Responsibility) | Judge | `OPENROUTER_MODEL` | `minimax/minimax-m3` |

`OPENROUTER_MODEL` defaults to `z-ai/glm-5.3`. Version 2's models are fixed in [server/src/model/participants.ts](server/src/model/participants.ts); startup stops with a clear message if they are not seven different models.

## The two live trials

Both were run by the student on the deployed app on 2026-12-23. The saved run records are [docs/trials/version-1.json](docs/trials/version-1.json) and [docs/trials/version-2.json](docs/trials/version-2.json). [docs/trials/README.md](docs/trials/README.md) has the details, each judge's verdict listed separately, and the known limits.

| Trial | Run | Time (UTC) | Tokens | Estimated list-price cost |
|---|---|---|---|---|
| Version 1 | [11a4c2e5-52cc-4a21-9893-fa68e1e16f22](https://tribunal-paq5.onrender.com/runs/11a4c2e5-52cc-4a21-9893-fa68e1e16f22) | 18:57:46 to 19:01:13 | 100,386 | about $0.11 |
| Version 2 | [7bcae6f9-2536-422b-b6e5-8851cd756bc7](https://tribunal-paq5.onrender.com/runs/7bcae6f9-2536-422b-b6e5-8851cd756bc7) | 19:01:54 to 19:03:27 | 47,050 | about $0.04 |

## Independence and failures

- **Advocates are blind to each other.** Each advocate receives only the charge sheet, its own profile, the evidence rules and the output format.
- **Judges are independent.** Each judge receives only the charge sheet, all four valid advocate arguments, its own profile and the output format. A judge never receives another judge's ruling, reasoning or context.
- **The judge gate.** No judge starts until all four advocate results are valid.
- **Verdicts stay separate.** They are never merged, counted, averaged or ranked, in the interface or in the data. The user makes the final judgment.
- **Failures stay failures.** A failure is stored and shown as a failure with its reason; it is never replaced by a default verdict, a blank result or invented text. The raw answer and the rule it broke are kept.
- **Retries keep history.** A retry is a new attempt with the same stored input, and the failed attempt stays on record. After a server restart, interrupted attempts are marked failed and can be retried.
- **Quota protection.** At most one run is active at a time, and a daily model-call limit counts every provider call, including failures and retries, in the database.

## Architecture

One npm package with three source areas:

| Area | What it does |
|---|---|
| `web/` | React + Vite + TypeScript screens. Real URLs for `/`, `/case` and `/runs/:id`; the browser displays state and sends actions but never decides which agent runs. |
| `server/` | Node.js + Fastify + TypeScript. Case loading, charge-sheet and output validation, prompt building, the server-only OpenRouter client, the advocate/judge workflow, quota guards, startup recovery, storage and the HTTP API. |
| `shared/` | Declaration-only request and response types used by both sides ([shared/api.d.ts](shared/api.d.ts)). |

Results live in Postgres (Neon Free in production) through embedded migrations and typed repositories. The model is called only from the server, through OpenRouter, with the API key in a server environment variable. Tests replace the model with a simulated client and the database with in-process PGlite.

## Setup

Node.js `24.22.1` is pinned in `package.json`.

```powershell
npm install
```

To run the full app, copy `.env.example` to `.env` and fill in `DATABASE_URL` and `OPENROUTER_API_KEY`, then apply the migrations and start it:

```powershell
npm run db:migrate
npm run dev
```

Never commit `.env`. To try the interface without keys, run the real API and web app with an in-memory database and scripted answers:

```powershell
npm run dev:simulated -- --scenario all-succeed
```

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm run dev` | Fastify on `http://localhost:3000` (or `PORT`) and Vite on `http://localhost:5173`, which proxies `/api` |
| `npm run dev:simulated -- --scenario <name>` | Real API and web app with in-memory PGlite and generated scripted answers; no `.env`, no OpenRouter, no Neon. Scenarios: `all-succeed`, `advocate-retry`, `judge-retry`, `all-advocates-fail`, `daily-limit` |
| `npm run typecheck` | Type-check server, tests and frontend |
| `npm test` | Run the test suite (PGlite and simulated answers only) |
| `npm run build` | Build `dist/web` and `dist/server`, copying case assets |
| `npm start` | Serve the built app from `dist/server/index.js` on `0.0.0.0`, `PORT` default `3000` |
| `npm run db:migrate` | Apply embedded migrations to `DATABASE_URL` |
| `npm run model:probe -- <agent> [--version 1\|2]` | One live OpenRouter call for one participant; a test, never a Tribunal result, and not run without the student asking |

## Tests

`npm test` uses PGlite and simulated model answers only. It never reads `.env` and never calls OpenRouter. The web component tests run in jsdom with `@testing-library/react` and `@testing-library/user-event`.

The true-parallel PostgreSQL checks in `tests/storage-postgres-parallel.test.ts` need `TEST_DATABASE_URL`; they visibly skip locally when it is unset and run in GitHub Actions against `postgres:18`. CI runs install, typecheck, tests and build on every push and pull request, with no secrets. The pre-commit hook (`.githooks/pre-commit`) scans staged secrets and runs typecheck and tests; enable it once per clone with `git config core.hooksPath .githooks`.

## Known limits

- Render Free sleeps after inactivity, so the first page load can take about a minute.
- Runs are public and there are no accounts. A charge sheet is immutable once a run starts; editing it creates a new run.
- Model calls use paid OpenRouter credit, so the app allows one active run and a daily call limit (default 42 calls per UTC day, configurable on the server). If the credit runs out, runs fail visibly.
- Model answers can be imperfect. In the version 2 trial, Daenerys's second point supports the opposing side, and Grey Worm states that Jon could have restrained or arrested her without labelling it as a guess, as the evidence rules require. These were left unchanged. The validators check the structure of an answer, not the quality of its reasoning.
- The true-parallel PostgreSQL suite is skipped locally unless `TEST_DATABASE_URL` is set.
- Screen-reader testing and a complete keyboard pass have not been done; [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) records what has and has not been checked.

## How it was built

OpenCode wrote the application code. Claude Code drafted prompts and reviewed the work; it also revised the specification, converted the case files to Markdown and drafted the first project documents. The student directed the project, approved every plan, committed, deployed, and ran the live trials.

## Audit trail

| Where | What it holds |
|---|---|
| [docs/AUDIT_LOG.md](docs/AUDIT_LOG.md) | Every turn of work: intent, prompt, model, changes, verification and failures |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Each decision made, with its reason |
| [docs/PLAN.md](docs/PLAN.md) | The approved stack, limits, build order and verification |
| [docs/prompts/](docs/prompts/) | The saved instructions given to the coding agent |
| [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) | AC-01 to AC-25 with result, evidence and how to repeat each check |
| [docs/trials/](docs/trials/) | The two live trial records, their verdicts and known limits |
| [docs/LESSONS.md](docs/LESSONS.md) | Rules learned from recorded failures |
| [SPECIFICATION.md](SPECIFICATION.md) | What the Tribunal must do |
| [docs/case/](docs/case/) | The case facts, profiles and required output formats |

The code is public at https://github.com/gagan-1001/tribunal.

Course project for Agentic Software Engineering, Plaksha University.
