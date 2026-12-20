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

## Open

None.

Stopping conditions requiring the student's answer:

- The approved model is unavailable: stop before choosing another.
- Render or Neon asks for payment: stop and report it.
