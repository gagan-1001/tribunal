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

## Turn 4: record step 1 deployment and implement step 2 (2026-12-20)

- **Intent:** record that step 1 is complete and deployed on Render Free at `https://tribunal-paq5.onrender.com` from commit `0a4ba14`, with build command `npm ci --include=dev && npm run build`, start command `npm start`, health check path `/api/health`, and live page plus `/api/health` checked on 2026-12-20 and both returning HTTP 200. Then implement only build step 2: TRB-JS-001 charge sheet as structured data with every field in `SPECIFICATION.md` section 4.3 using the exact wording of `docs/case/charge-sheet.md`, a case-file loader that works in development and from the built app, and a server-side charge-sheet validator with required fields, types, list sizes, maximum lengths in Unicode code points and only the two allowed verdicts. Do not start step 3 and do not add screens, API endpoints or database code. Do not change `docs/case/` and do not commit.
- **Prompt:** student message of 2026-12-20 specifying the deployment record and step 2 scope (no prompt file added).
- **Agent and model:** OpenCode, DeepSeek V4.1 Flash 1214 Free (`opencode/deepseek-v4.1-flash-free`).
- **Commit before the run:** `0a4ba14` ("Add app skeleton with health check, environment validation and tests"); working tree was clean.
- **Plan approved:** yes, with scope fixed by the student: record step 1 deployment, implement only step 2, and stop and ask if specification and case file conflict. Checked `SPECIFICATION.md` section 4.3 against `docs/case/charge-sheet.md`; no conflict found. `docs/case/` was not modified.
- **Changes:**
  - Recorded step 1 completion and deployment in `README.md` (live URL, health check, commit `0a4ba14`, commands, live check on 2026-12-20) and `AGENTS.md` (current state and deploy commands).
  - Added `server/src/validation/charge-sheet.ts`: section 4.3 `ChargeSheet` type, all required fields, maximum lengths counted with `[...text]`, whitespace-only text treated as empty without trimming, list size and item limits, strict `allowedVerdicts` checking (exactly `JUSTIFIED` and `NOT JUSTIFIED` once each), unknown-field rejection, all issues reported at once as `{ field, item?, message }` with 1-based list item numbers, non-object rejection, and returning the original submitted object unchanged on success.
  - Added `server/src/case/loader.ts`, `server/src/case/trb-js-001.ts` and `server/src/case/index.ts`: verbatim case-file loading with path-traversal rejection; TRB-JS-001 structured defaults matching the case file field for field and deeply frozen.
  - Added `scripts/copy-case-assets.mjs` and changed `build:server` to copy `docs/case` into `dist/server/case-assets`; updated `server/src/index.ts` to load all case files and validate the TRB-JS-001 defaults at startup with a clear failure if missing.
  - Added `tests/case-charge-sheet.test.ts` (independent markdown parser cross-checking every field), `tests/case-loader.test.ts` and `tests/charge-sheet-validator.test.ts` (valid case, items matching the case file, each field missing/empty/spaces/wrong type, limits at and over with emoji, verdict errors, combined errors, non-object input, and no trimming or mutation).
  - Updated `docs/DECISIONS.md` and this log. No screens, API endpoints or database code; no changes to `docs/case/`; no commit.
- **Verification:**
  - `npm run typecheck`: passed (server, tests and frontend).
  - `npm test`: passed, 7 test files and 152 tests.
  - `npm run build`: passed; Vite built `dist/web/index.html` and assets, `tsc` built `dist/server`, and `scripts/copy-case-assets.mjs` copied case assets to `dist/server/case-assets`.
  - Built loader check: resolved case directory was `dist/server/case-assets`, loaded all 9 case files verbatim, and `validateChargeSheet(TRB_JS_001_CHARGE_SHEET)` returned `ok: true`.
  - Built app check: started `dist/server/index.js` with `PORT=4315`; logged `Loaded 9 case files; TRB-JS-001 charge sheet is valid.` and `Tribunal server listening on 0.0.0.0:4315`; `GET /api/health` returned HTTP 200 `{"status":"ok"}`; `GET /` returned HTTP 200 containing the Tribunal page. Process was stopped afterwards.
  - Acceptance criteria: AC-01 backend validation part, AC-17 validator naming fields, AC-19 length rejection and no-side-effect validator behavior checked by tests. These are only partly met until the form (step 10a), HTTP API (step 9) and workflow/storage (steps 3 and 7) exist to show the rejection in the app and prove no run/attempt row is created. No database, screen or API code exists in step 2.
  - `git diff --check`: no errors; `docs/case/` unchanged.
- **Failures and how they were handled:**
  - First `npm run typecheck` failed with 3 errors: `tests/case-charge-sheet.test.ts` line 103 (`TS2322`: test parser returned a string for `exclusions` instead of a list) and `tests/charge-sheet-validator.test.ts` lines 443 and 447 (`TS2345`: passed `unknown` property to `countCodePoints`). The same test-parser mistake made the first `npm test` fail 1 of 152 tests (exclusions string versus array). Fixed the parser to wrap the exclusion line in an array and used typed local strings in the code-point test; typecheck passed and all 152 tests then passed.
  - First built-loader check used a PowerShell inline `node -e` command; PowerShell stripped the double quotes from the JavaScript and Node failed with `SyntaxError: Unexpected token '.'`. Reran the same check from a temporary script and got the built-loader and built-app results above.

## Template for later turns

- **Intent:**
- **Prompt:** link to the file in `docs/prompts/`
- **Agent and model:**
- **Commit before the run:**
- **Plan approved:** yes or no, and any corrections
- **Changes:**
- **Verification:** which acceptance criteria were checked, how, and the result
- **Failures and how they were handled:**
