# Audit log

Newest entry last. Each entry covers one turn of work.

## Turn 0: specification and context (2026-12-20)

- **Intent:** prepare the 22 December checkpoint: specification, context file and repository.
- **Context supplied:** Session 4 slides, the Jon Snow case asset pack (version 1.0), and specification version 1.0.
- **Tools:** Claude Code (Claude Opus 5.5) revised the specification to version 1.1, converted the asset pack to Markdown, and drafted the other documents. It also reviewed the OpenCode plan and suggested corrections. OpenCode was not used in this turn.
- **Changes:** documents only, no application code. Specification changes are listed in its section 17.
- **Verification:** the converted case files were compared with the asset pack by script. Review by the student: Done


## Turn 1: approve plan and record step 0 (2026-12-20)

- **Intent:** save the approved plan with the student's changes, record the approved decisions, update project instructions and specification limits, and write no application code.
- **Prompt:** approval of the plan produced for `docs/prompts/01-plan.md` (student message, 2026-12-20).
- **Agent and model:** OpenCode, DeepSeek V4.1 Flash 1214 Free (`opencode/deepseek-v4.1-flash-free`).
- **Commit before the run:** `55a016e` ("Add context file, decisions and audit log to guide and record agent work"); working tree was clean.
- **Plan approved:** yes, with changes: `factRefs` and separate objection/answer fields; model `z-ai/glm-5.3:free` with stop-and-ask if unavailable; Render Free + Neon Free with stop if payment is requested; parallel calls within each stage and 180-second configurable timeout; immutable charge sheets and retries reusing exact input snapshots; public access with a notice on the charge-sheet form; one active run at a time; configurable daily model-call limit counting retries; maximum lengths for charge-sheet fields; checkpoint target limited to steps 0–2.
- **Changes:** added `docs/PLAN.md`; updated `docs/DECISIONS.md`, `AGENTS.md`, `SPECIFICATION.md` (version 1.2: field lengths, one-active-run rule, daily call limit, public/confidentiality notice, AC-19 to AC-22 and change record) and this log. No application code.
- **Verification:** no application code or tests to run. Checked the edited documents against the approved changes and ran `git diff --check` with no errors.
- **Failures and how they were handled:** none.

## Turn 2: correct the active-run rule (2026-12-20)

- **Intent:** correct the approved one-active-run rule so a run stopped with a failed attempt is incomplete but not active, does not block new runs, keeps its failures visible and can be retried later; update the specification, plan, decisions and context file, and add a test to the plan; write no application code and do not commit.
- **Prompt:** student message of 2026-12-20 requesting the rule correction (no prompt file added).
- **Agent and model:** OpenCode, DeepSeek V4.1 Flash 1214 Free (`opencode/deepseek-v4.1-flash-free`).
- **Commit before the run:** `ee3298d` ("Record approved plan, stack decisions and quota limits"); working tree was clean.
- **Plan approved:** yes, with this correction: a run is active only while it has a `PENDING` or `RUNNING` attempt or is about to start its judge stage; a run stopped with a failed attempt is incomplete, not active and retryable later; a retry is refused with a clear message while another run is active.
- **Changes:** updated `SPECIFICATION.md` (version 1.3: section 7.7, AC-20, section 15 constraint and change record), `docs/PLAN.md` (approved changes, active-run table row, quota behaviour, workflow/storage notes and build-step tests), `docs/DECISIONS.md`, `AGENTS.md` and this log. No application code; no commit.
- **Verification:** no application code or tests to run. Reviewed the edited documents against the new rule and ran `git diff --check` with no errors.
- **Failures and how they were handled:** none.

## Turn 3: local part of step 1 (2026-12-20)

- **Intent:** implement only the local part of build step 1: React + Vite + TypeScript frontend, Fastify + TypeScript backend serving the built frontend, `GET /api/health`, health-status page, environment validation, working dev/typecheck/test/build/start commands, pinned Node version, updated `.env.example`, tests for health, environment validation and secret-free browser bundle, and updated records. Do not deploy, do not start step 2 and do not commit.
- **Prompt:** student message of 2026-12-20 specifying the local step-1 scope (no prompt file added).
- **Agent and model:** OpenCode, DeepSeek V4.1 Flash 1214 Free (`opencode/deepseek-v4.1-flash-free`).
- **Commit before the run:** `f3fcdb9` ("Stop failed runs from blocking new runs; remove duplicate drafts; complete tool record"); working tree was clean.
- **Plan approved:** yes, with the scope fixed by the student: local part of step 1 only, no deployment and no step 2.
- **Changes:** added `package.json`, `package-lock.json`, TypeScript/Vite/Vitest configs, `server/src/config.ts`, `server/src/app.ts`, `server/src/index.ts`, `web/index.html`, `web/src/main.tsx`, `web/src/App.tsx`, `web/src/styles.css`, `tests/config.test.ts`, `tests/health.test.ts`, `tests/bundle.test.ts` and `tests/env-example.test.ts`; updated `.env.example`, `README.md`, `AGENTS.md`, `docs/DECISIONS.md` and this log (including removing the duplicated "Tools:" label in Turn 0). No deployment and no commit.
- **Verification:**
  - `npm run typecheck`: passed (server, tests and frontend).
  - `npm test`: passed, 4 test files and 29 tests (health endpoint, environment validation, startup failure with fake secrets, built browser bundle secret/variable scan, `.env.example`).
  - `npm run build`: passed; Vite produced `dist/web/index.html` plus CSS/JS assets, and `tsc` produced `dist/server`.
  - Built start with `PORT=4310`: `GET /api/health` returned HTTP 200 `{"status":"ok"}`; `GET /` returned HTTP 200 with the built `index.html` and built asset reference; server logged `Tribunal server listening on 0.0.0.0:4310`; server stopped and no listener remained on 4310.
  - Dev check with `PORT=4312`: Vite proxy `GET /api/health` returned HTTP 200 `{"status":"ok"}`; Vite `GET /` returned HTTP 200 with the Tribunal title; Fastify direct health returned HTTP 200; dev processes stopped and no listeners remained.
  - `git diff --check`: no errors.
- **Failures and how they were handled:**
  - First `npm test` failed with "No test files found, exiting with code 1" because Vitest used the Vite root `web`; added `vitest.config.ts` with the project root and `tests/**/*.test.ts`, and included it in typecheck.
  - Next `npm test` had 2 of 29 failures because the test asserted `"0"` did not appear in an error message that contained the numeric maximum `9007199254740991`; changed the numeric validation tests to assert the exact safe message; all 29 tests passed.
  - First built-start check script failed after `/api/health` because it assigned to PowerShell's read-only `$home` variable; reran with a different variable name and confirmed `/` serves the built page.
  - Dev check attempts using `127.0.0.1:5173` did not connect because Vite was listening on `localhost` (IPv6 `::1`); confirmed the dev proxy and page using `http://localhost:5173` and cleaned up the processes.

## Template for later turns

- **Intent:**
- **Prompt:** link to the file in `docs/prompts/`
- **Agent and model:**
- **Commit before the run:**
- **Plan approved:** yes or no, and any corrections
- **Changes:**
- **Verification:** which acceptance criteria were checked, how, and the result
- **Failures and how they were handled:**
