# Approved plan — Tribunal

- **Status:** Approved by the student on 20 December 2026, with changes
- **Plan prompt:** `docs/prompts/01-plan.md`
- **Scope:** Build Tribunal by 24 December 2026, 23:59
- **Checkpoint:** Only steps 0–2 are targeted before 22 December 2026, 12:00

This plan records the stack and implementation choices approved after the first plan. Behaviour and limits remain governed by `SPECIFICATION.md` and the case files in `docs/case/`.

## Approved changes to the first plan

- Each advocate point and each judge reason has `factRefs`: a non-empty list of valid indices into the charge-sheet agreed facts. Objection and answer are separate fields.
- The approved models are the two-version table below. Version 1 uses `OPENROUTER_MODEL`, default `z-ai/glm-5.3`, for all seven participants. Version 2 uses seven different models. If an approved model is unavailable, stop and ask the student before choosing another.
- Render Free with Neon Free is approved, including cold starts and interrupted attempts. If either asks for payment, stop and tell the student.
- Advocates run in parallel with each other, and judges run in parallel with each other. Time limit is **180 seconds per model call**, configurable.
- Charge sheets are immutable. Editing creates a new charge sheet and run. A retry copies the failed attempt's exact input snapshot, including the model ID.
- Public access without login is accepted. The charge-sheet form displays: “Do not enter personal or confidential information. Runs are public and text is sent to an external model provider.”
- Only one run may be active at a time. A run is active only while it has a `PENDING` or `RUNNING` attempt or while the workflow is about to start its judge stage. A run stopped with a failed attempt is incomplete but not active: it does not block new runs, its failures stay visible, and it can be retried later. A retry is refused with a clear message while another run is active.
- A configurable daily limit on model calls counts every provider call, including retries.
- When a limit is reached, the interface explains why and no agent starts.
- Every charge-sheet field has a maximum length.
- Only steps 0–2 are targeted before the 22 December 2026, 12:00 checkpoint.

## Two-version update (23 December 2026)

The updated asset pack adds one paragraph: build the Tribunal in two versions. Everything except the model is shared.

| Participant | Version 1 | Version 2 |
|---|---|---|
| Jon Snow | `OPENROUTER_MODEL` | `z-ai/glm-5.3` |
| Tyrion Lannister | `OPENROUTER_MODEL` | `google/gemini-3.1-flash-lite` |
| Daenerys Targaryen | `OPENROUTER_MODEL` | `mistralai/mistral-large-2512` |
| Grey Worm | `OPENROUTER_MODEL` | `openai/gpt-oss-120b` |
| Judge A | `OPENROUTER_MODEL` | `deepseek/deepseek-v4-pro` |
| Judge B | `OPENROUTER_MODEL` | `qwen/qwen3.7-plus` |
| Judge C | `OPENROUTER_MODEL` | `minimax/minimax-m3` |

- `OPENROUTER_MODEL` defaults to `z-ai/glm-5.3`.
- The version is stored on the run (migration `0002`), defaults to 1, and cannot change.
- `POST /api/runs` takes `{ version, chargeSheet }`; `GET /api/case`, `GET /api/runs` and `GET /api/runs/:id` expose the version and models.
- `npm run model:probe -- <agent> [--version 1|2]` uses the participant's configured model.
- The provider schema uses only `type`, `properties`, `required`, `additionalProperties`, `items` and `enum`; the server validators still enforce every rule.
- A retry copies the stored snapshot and model; a failed model is never replaced.
- Both versions share one active-run rule and one daily call limit.

## 1. Recommended stack, database and host

| Choice | Decision | Reason | How it meets section 15 of the specification |
|---|---|---|---|
| Frontend | React + Vite + TypeScript | The screen-based UI needs no server rendering; the backend can serve the built files | UI only displays state and collects input |
| Backend | Node.js + Fastify + TypeScript, one long-running service | One language and one process for API, workflow worker and startup recovery | Server enforces validation, workflow gates, isolation, quota and retries; model calls are not tied to a browser request |
| Database | Neon Free Postgres, typed SQL repositories and migrations | Persistent managed Postgres independent of Render's ephemeral filesystem | Survives restarts and redeploys; Free plan is permanent, with 1 GB storage and scale-to-zero |
| Host | Render Free Web Service, serving the React build and API | One free public HTTPS URL and a long-running Node process with a startup hook | Runs the workflow outside the browser request; startup recovery marks leftover `RUNNING` attempts as `FAILED: interrupted`. Render sleeps after 15 minutes idle and takes about a minute to wake; client polling keeps it awake during an active run |
| Model | OpenRouter, server-side only. Version 1 uses `OPENROUTER_MODEL` (default `z-ai/glm-5.3`) for all seven; version 2 uses the seven-model table below | The updated assignment requires both a single-model and a seven-model version, and the free `z-ai/glm-5.3:free` was too busy in a live test and is listed to expire on 2027-01-07 | 7 calls per full run in either version. Parallel advocates and judges keep a run within 20 requests/minute. Retries also count against the daily limit |
| Agent calls | Parallel within each stage: 4 advocates, gate, then 3 judges | Two waits instead of seven sequential waits | Independence comes from separate frozen inputs, not sequential execution |
| Per-call time limit | 180 seconds, configurable, then `FAILED` with a timeout reason | Gives a free model time to answer without hanging a run | Failure is visible and retryable; no hidden automatic retry |
| Daily call limit | Configurable `DAILY_MODEL_CALL_LIMIT`, default **42** calls per UTC day | Leaves headroom below OpenRouter's 50 free calls/day; 42 calls is six full runs | Counts every provider call, including failed calls and retries; stored in the database so restarts do not reset it |
| Active runs | At most one active run at a time | Prevents overlapping runs consuming the daily quota without letting one permanent failure lock the app | A run is active only while it has a `PENDING` or `RUNNING` attempt or is about to start its judge stage. A run stopped with a failed attempt is incomplete, not active, does not block new runs, keeps its failures visible and can be retried later. A retry is refused while another run is active |
| Validation | OpenRouter JSON Schema response format plus strict server-side validation | Provider guidance is not proof of a valid response | Invalid output is never `COMPLETED`; raw answer and rule broken are retained |

### Charge-sheet maximum lengths

Length is counted in Unicode code points on the submitted text without trimming.

| Field | Limit |
|---|---|
| `caseId` | 64 characters |
| `title` | 200 characters |
| `source` | 300 characters |
| `defendant` | 150 characters |
| `affectedParty` | 150 characters |
| `act` | 2,000 characters |
| `question` | 1,000 characters |
| `allowedVerdicts` | Fixed to exactly `JUSTIFIED` and `NOT JUSTIFIED` |
| `judgmentType` | 1,000 characters |
| `agreedFacts` | 1–20 items, each 1–1,000 characters |
| `openQuestions` | 1–20 items, each 1–1,000 characters |
| `noteToJudges` | 2,000 characters |
| `evidenceRules` | 1–15 items, each 1–1,000 characters |
| `exclusions` | 1–15 items, each 1–1,000 characters |

An over-length field or list is rejected with the field named. The form keeps the entered values and no agent starts.

### Quota behaviour

- A run is active only while it has a `PENDING` or `RUNNING` attempt, or while the workflow is about to start its judge stage. A run stopped with a failed attempt is incomplete but not active: it does not block new runs, its failures stay visible, and it can be retried later.
- A retry is refused with a clear message while another run is active.
- Starting a new run requires no active run and at least 7 model calls remaining in the UTC day. Otherwise the request is refused with a clear message; no run, attempt or provider call is created.
- Before every provider call, including a retry, the workflow checks the persisted daily counter. Only a provider request actually started increments the counter.
- If the limit is reached during a started run, no further provider call starts. The affected attempt is recorded as `FAILED` with reason “Daily model call limit reached”. A retry the same UTC day is refused with the same clear message and starts no agent. The counter resets at 00:00 UTC.

## 2. Modules

| Module | Responsibility |
|---|---|
| `case` and `profiles` | Load immutable case asset files verbatim and expose the four advocate profiles and three judge profiles by ID. No profile editing in application code. |
| `validation` | Charge-sheet field and length validation, strict output schemas, word counting, exact verdict checking and structured errors. |
| `prompting` | Build complete messages for one advocate or one judge. Advocate builder accepts only charge sheet, evidence rules, its own profile and output format. Judge builder accepts only charge sheet, the four validated advocate outputs, its own profile and output format. |
| `model` | Server-only model interface, OpenRouter client, timeout, response metadata and error classification. No browser import; API key only from server environment. |
| `workflow` | Create runs, claim and execute attempts, enforce the active-run rule in specification section 7.7 and the daily call limit, enforce the advocate gate, trigger judge creation, retry failed attempts and run startup interruption recovery. |
| `storage` | Database schema, migrations and repositories for charge sheets, runs, attempts and the daily call counter. Owns constraints that prevent invalid states. |
| `http` | Fastify API, static serving and response serialization. Never returns secrets or internal configuration. |
| `web` | React screens and API polling. It displays state and sends user actions; it does not decide which agent runs. |
| `shared` | Shared request/response types only. Workflow and provider logic stay server-side. |
| Tests | Simulated model client recording every request and returning scripted success, failure, timeout or malformed answers. No live calls. |

## 3. Data stored

### Charge sheet

`charge_sheets`, immutable once submitted:

- `id`, `case_id`, `title`, `source`, `defendant`, `affected_party`, `act`, `question`
- `allowed_verdicts`, `judgment_type`
- `agreed_facts` (ordered list), `open_questions` (ordered list)
- `note_to_judges`, `evidence_rules` (ordered list), `exclusions` (ordered list)
- `created_at`

A valid charge sheet is stored as a new row. Editing before a run creates a new charge sheet; an existing run never changes its snapshot. Invalid submissions create no charge sheet, run or attempt.

### Run

`runs`:

- `id`, `charge_sheet_id`, `created_at`, `started_at`, `completed_at`
- No overall verdict, winner, count or majority field exists.

Stage and progress are derived from attempts. A run is active only while it has a `PENDING` or `RUNNING` attempt, or while the workflow is about to start its judge stage. A run stopped with a failed attempt is incomplete but not active. A database constraint or transaction guard enforces at most one active run under this definition, including the transition into the judge stage.

### Agent attempt

`agent_attempts` stores one attempt, including every failed attempt:

- `id`, `run_id`
- `agent_key`: one of the four advocates or three judges
- `stage`: `ADVOCATE` or `JUDGE`
- `attempt_number`, `retry_of_attempt_id`
- `status`: `PENDING`, `RUNNING`, `COMPLETED`, `FAILED`
- `input_snapshot`: exact request to send, including full message text, profile ID, charge sheet ID, model ID, JSON schema and generation settings. It never includes an API key.
- `raw_response`: exact text returned by the model, including malformed or invalid answers
- `parsed_output`: validated result, present only for `COMPLETED`
- `failure_code`: provider error, rate limit, timeout, invalid format, daily limit reached or interrupted
- `failure_summary`: plain-language message for the interface
- `failure_details`: structured rule violations or provider status, without secrets
- `provider_metadata`, `created_at`, `started_at`, `provider_call_started_at`, `finished_at`

Rules:

- Unique `(run_id, agent_key, attempt_number)`.
- Only one `PENDING` or `RUNNING` attempt per agent per run.
- `COMPLETED` requires validated `parsed_output`; `FAILED` requires a failure and has no parsed output.
- The input snapshot is saved before the provider call, so even a provider failure has the exact input on record.
- The four advocate attempts are created with the run. Judge attempts are created only in the transaction that confirms all four advocate attempts are valid.
- A retry inserts a new attempt with the next attempt number and copies the failed attempt's `input_snapshot` exactly. Earlier rows are never overwritten.
- Startup recovery changes every `RUNNING` attempt to `FAILED` with code `INTERRUPTED` and reason “Failed: interrupted”. Completed attempts are untouched.

### Daily model-call counter

`model_call_usage`:

- `day_utc` (primary key, UTC date), `calls` (non-negative integer, default 0), `updated_at`
- Atomically incremented when a provider request starts.
- Counts all provider calls, including provider errors, timeouts, invalid outputs and retries.
- Persists across restarts and deployments, so the limit is not reset by a server restart.

## 4. Judge isolation and the test that proves it

Design:

1. The judge prompt builder's signature accepts the charge sheet, exactly four validated advocate outputs, one judge profile and the output format. It has no parameter for judge results.
2. The workflow builds and stores three separate immutable snapshots. Judge B's execution reads only Judge B's snapshot; no shared conversation, memory or context exists.
3. Judge attempts are created only after the gate finds four completed, validated advocate results. A failed advocate creates no judge attempts and makes no judge calls.
4. A judge retry copies that judge's original snapshot. Even when two other judges have already completed, the retry does not read their results.
5. Judges receive the four valid advocate outputs, not advocate raw responses or execution metadata.

Test in the workflow suite:

- Use the simulated model to give the four advocates distinct sentinel text.
- Give the judges distinct sentinel text in their reasons/objections. Make Judge A and Judge C succeed and Judge B fail validation.
- Retry Judge B after A and C have saved results.
- Inspect every recorded request and every stored `input_snapshot`:
  - each contains all four advocate outputs;
  - each contains exactly one judge profile;
  - no input for Judge A contains any Judge B or C output sentinel, and likewise for the others;
  - Judge B's retry snapshot is identical to Judge B's first snapshot;
  - no judge call occurs while any advocate is missing or failed;
  - no judge attempt or call exists for an unfinished advocate stage.

## 5. Ordered build steps

Each step ends with tests, an audit-log entry, any new decision recorded, and a separate commit. Commands below are to be wired in step 1 and added to `AGENTS.md`.

| Step | Deliverable and commit | Acceptance criteria | How you check it |
|---|---|---|---|
| 0 | Record approved plan, decisions and commands in `PLAN.md`, `DECISIONS.md`, `AGENTS.md` and the specification changes | Governance | Review the diff and commit |
| 1 | Project skeleton, environment validation, health endpoint, initial Render + Neon deployment | Supports AC-15, AC-16 | `npm run typecheck`, `npm test`, `npm run build`; open public `/api/health`; confirm no secret is in the client bundle |
| 2 | Case asset loading, TRB-JS-001 structured defaults, charge-sheet validator including maximum lengths | AC-01 (backend), AC-17, AC-19 | Tests for valid case, each invalid field, empty question, wrong verdicts and over-length fields; invalid case creates no run or attempt |
| 3 | Database schema, migrations, repositories and persistence tests | AC-14 | Migration tests; save and reload through a fresh connection; verify constraints, one active run as defined in section 7.7 including the judge-stage transition, daily counter persistence and that failed rows cannot hold a parsed result |
| 4 | Profile loader and advocate/judge prompt builders | AC-03, AC-04 (input), AC-07, AC-08 (builder) | Tests inspect exact generated messages: own profile only, same charge sheet, four advocate outputs for judges, no peer judge data |
| 5 | Strict advocate and judge schemas and validators | AC-05, AC-09 | Tests for missing fields, exactly three advocate points, at least one valid fact reference per point/reason, 120 versus 121 words by whitespace, strict verdict values with no comments or normalisation, and raw answer retained on failure |
| 6 | Server-only OpenRouter client, 180-second configurable timeout and simulated client | Failure paths, secret handling | Tests for provider error, 429, timeout and malformed response; fake API key never appears in logs, responses or snapshots; tests make zero network calls |
| 7 | Advocate workflow, retry, one-active-run guard, daily call limit and judge gate | AC-02, AC-03, AC-05, AC-12, AC-14, AC-18, AC-20, AC-21 | Simulated runs: four separate calls; one invalid advocate blocks all judges; retry creates attempt 2 while attempt 1 stays; completed advocates are not rerun; second run refused while a run has a `PENDING` or `RUNNING` attempt or is about to start its judge stage; a run stopped with a failed attempt is incomplete and not active, does not block a new run, keeps its failure visible, and can be retried later; a retry is refused while another run is active; daily counter blocks calls and retries at the limit |
| 8 | Judge workflow, retry, isolation and startup interruption recovery | AC-06, AC-07, AC-08, AC-09, AC-11 (storage), AC-12, AC-14, AC-18, AC-21 | Isolation test above; restart test changes `RUNNING` to interrupted; quota counter survives restart; failures remain failures; three results remain separate |
| 9 | HTTP API for submission, run state and retry, plus worker wiring | AC-01, AC-12, AC-13 (server), AC-14, AC-17, AC-18, AC-19, AC-20, AC-21 | HTTP integration tests with simulated model; invalid submission returns named fields and starts nothing; limit and active-run refusals are clear; a retry while another run is active is refused clearly; reload returns stored state; retry endpoint rejects completed attempts |
| 10a | Intro and charge-sheet screens, prefilled case, inline field errors that keep entered values, public/confidentiality notice | AC-01, AC-13, AC-17, AC-19, AC-22 | Component tests and browser check with simulated service; confirm notice is visible |
| 10b | Progress, advocate cards, loading, empty, failure, partial states, quota/active-run messages and Retry controls | AC-02, AC-05, AC-12, AC-13, AC-20, AC-21 | Component tests for every state, including an incomplete failed run that is not active, a retry refused while another run is active, and browser reload resuming from stored state |
| 10c | Three judge sections side by side, all required fields, final user-judgment notice | AC-10, AC-11, AC-13 | Component tests assert three separate sections and no majority, count, winner, ranking or combined conclusion |
| 11 | Final documentation and deployment check, done on 2026-12-24: `README.md` rewritten for a first-time reader, [docs/ACCEPTANCE.md](ACCEPTANCE.md) added with AC-01 to AC-25, [docs/trials/README.md](trials/README.md) added, and the records updated. The two live deployed runs were made on 2026-12-23 and saved in [docs/trials](trials/) | AC-15, AC-16, all regression checks | Run the local checklist with simulated answers; open the public URL and the public repository; inspect the two saved live trials (every participant completed, judges after the advocate gate, judge inputs isolated); verify stored records, failure states and secret absence |

**Step 8 recovery correction #7:** After a server crash, a run can stay active from leftover `PENDING` attempts, or from all four advocates being completed with no judge attempts created yet. Startup recovery must handle both of those states as well as `RUNNING` attempts, or no new run can start. Do not build recovery in step 3; it belongs to step 8.

### Schedule

- **By 22 December 2026, 12:00:** steps 0–2 only. This covers the approved plan and records, the project skeleton with tests and initial deployment, and the charge-sheet validation backend with maximum lengths.
- **22 December afternoon–23 December:** steps 3–10, each in its own reviewed commit.
- **24 December:** step 11, live smoke run, fixes and final documentation before 23:59.

Live OpenRouter calls are reserved for the deployed smoke run and at most one repeat. Automated tests use only the simulated model.

## 6. Approved answers and stopping conditions

1. Output schema includes `factRefs` and separate objection/answer fields. Every advocate point and judge reason needs at least one valid fact reference. Semantic relevance, “one sentence” position and principle-from-profile remain prompt and review requirements.
2. Models are the two-version table: version 1 uses `OPENROUTER_MODEL` (default `z-ai/glm-5.3`) for all seven; version 2 uses seven different models. If one is unavailable, stop and ask before choosing another.
3. Host is Render Free with Neon Free. If either asks for payment, stop and tell the student.
4. Parallel calls within each stage are approved; per-call timeout is 180 seconds, configurable.
5. Charge sheets are immutable; edits create a new charge sheet and run; retries reuse the exact input snapshot, including model ID.
6. Public access without login is accepted. The charge-sheet form shows the public/confidentiality notice.

There are no other open implementation questions. Stop and ask if the approved model or hosting/database choices become unavailable or require payment.
