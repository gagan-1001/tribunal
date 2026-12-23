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

## Turn 5: quality gates and context tidy-up (2026-12-23)

- **Intent:** add a tracked pre-commit gate and GitHub Actions CI, save the prompt, record lessons from earlier failures, tidy `AGENTS.md`, and record the gate decision. Do not start build step 3, change application code, `SPECIFICATION.md`, `docs/case/` or dependencies, and do not commit.
- **Prompt:** `docs/prompts/05-gates.md`; plan approved with four corrections: never touch the real `.env` (test `.env` through an index-only blob), keep hooks LF and executable on Windows and Linux, warn when working-tree checks differ from the staged commit, and keep the stack plus stop conditions in `AGENTS.md`.
- **Agent and model:** OpenCode, DeepSeek V4.1 Flash 1214 Free (`opencode/deepseek-v4.1-flash-free`).
- **Tools:** Claude Code (Claude Opus 5.6) drafted the prompt and plan corrections and reviewed the result. Its review ran 11 hook cases in a separate clone; 10 were correct, and it found that `.env.local` was not refused, which is now fixed.
- **Commit before the run:** `de93f5c` ("Add Jon Snow charge sheet, case loader and charge sheet validation"); branch `turn-5-gates`; working tree was clean before planning.
- **Initial stop and resolution:** at implementation start, `git status --short` showed ` D .env.example`, an uncommitted deletion created when the student renamed the file instead of copying it. Per `AGENTS.md`, work stopped without edits. The student asked Claude Code to restore `.env.example` from Git; Claude Code restored it, not the student personally, and the tree was then clean. `.env` holds a real database credential; it was never opened, printed, edited, moved or deleted. The staged `.env` test used a harmless fake blob written with `git hash-object -w` and `git update-index --add --cacheinfo`; only that index entry was removed afterwards.
- **Plan approved:** yes, with the four corrections above.
- **Changes:**
  - Saved `docs/prompts/05-gates.md`.
  - Added `.githooks/pre-commit` and `.gitattributes` (`text eol=lf` for `.githooks/*`). The hook rejects staged `.env`, `.env.*` except `.env.example`, credential-shaped OpenRouter keys, database URLs with non-placeholder passwords, typecheck failures and test failures; it names the file without printing the value, warns when unstaged tracked or untracked non-ignored files make working-folder checks differ from the commit, and runs typecheck and tests. Activated with `git config core.hooksPath .githooks`; staged only the hook with mode `100755` and index/worktree LF.
  - Added `.github/workflows/ci.yml`: Node `24.22.1`, `npm ci --include=dev`, typecheck, tests and build on push and pull request, read-only permissions, no secrets.
  - Added `docs/LESSONS.md` with six rules, each taken from a failure recorded in Turns 3–4.
  - Rewrote `AGENTS.md` (68 lines): corrected step 2 to committed `de93f5c` with no live check recorded, named the approved stack, retained the model/Render/Neon stop conditions and every existing rule with a short reason, removed duplicated plan detail, linked `docs/LESSONS.md`, and added the four requested working rules plus hook setup.
  - Added the gate decision to `docs/DECISIONS.md` and this entry. No application code, specification, case files or dependencies changed.
- **Verification:**
  - Allowed fakes (staged temporary file with test-style OpenRouter values and placeholder/short DB passwords): hook exited `0`; typecheck passed; `7` test files and `152` tests passed. The temporary file was removed.
  - Staged fake OpenRouter-shaped key: hook exited `1` with `pre-commit: refused: possible OpenRouter API key in tests/__hook_fake_key__.txt`; captured output did not contain the fake key. Removed.
  - Staged DB URL with a real-looking fake password: hook exited `1` with `pre-commit: refused: possible database URL with password in tests/__hook_fake_db__.txt`; output did not contain the password. Removed.
  - Index-only fake `.env` blob: hook exited `1` with `pre-commit: refused: staged .env file: .env`. After `git update-index --force-remove .env`, `git check-ignore -v .env` reported `.gitignore:1:.env`, `git ls-files --stage -- .env` was empty, and status did not show `.env`.
  - Index-only fake `.env.local` blob after correction: hook exited `1` with `pre-commit: refused: staged .env file: .env.local`; removed. Index-only `.env.example` fake blob passed the credential scan and the hook exited `0`; its original index entry was restored.
  - Staged temporary failing test: typecheck passed; Vitest reported `1 failed | 7 passed` test files and `1 failed | 152 passed` tests; hook exited `1` with `pre-commit: refused: tests failed.` Removed.
  - Staged temporary typecheck failure: `tsc` reported `TS2322`; hook exited `1` with `pre-commit: refused: typecheck failed.` before tests ran. Removed.
  - Final direct hook run with changes present: printed the working-tree warning, typecheck passed, `7` test files and `152` tests passed, exit `0`.
  - `npm run build`: passed (Vite web build and server build; case assets copied). `git diff --check` and `git diff --cached --check`: no errors. `git ls-files --eol` showed `i/lf w/lf`.
  - CI workflow was added but not run remotely because nothing was pushed or committed. No commit was made.
- **Failures and how they were handled:** the accidental `.env.example` deletion caused the initial stop and was resolved when Claude Code restored `.env.example` from Git at the student's request. Claude Code's review also found that `.env.local` was not refused; the hook now rejects `.env.*` except `.env.example`, and the `.env.local` refusal and `.env.example` pass were retested.

## Turn 6: build step 3 database schema, migrations and repositories (2026-12-23)

- **Intent:** implement only build step 3: Postgres schema, embedded migrations, typed storage repositories, storage tests, required `DATABASE_URL` startup validation and a CI path for true-parallel PostgreSQL tests. Do not add prompts, model client, workflow, API endpoints or screens, do not build startup recovery, do not commit, and never open, print or edit `.env` or connect to Neon.
- **Prompt:** `docs/prompts/06-database.md` (student prompt drafted with Claude Code and approved with corrections).
- **Agent and model:** OpenCode, DeepSeek V4.1 Flash 1214 Free (`opencode/deepseek-v4.1-flash-free`).
- **Tools:** Claude Code (Claude Opus 5.6) drafted the prompt and plan corrections, and also reviewed the code and reproduced defects 1 and 2 on an in-memory database. It was not used to implement or run the final test suites.
- **Commit before the run:** `a7adf4a` ("Merge quality gates after review and green CI"); branch `step-3-database`; working tree was clean at the start.
- **Plan approved:** yes, with corrections: add the trigger-only `runs.is_active` column; refresh activity by locking the run row and recomputing in a later statement; enforce the judge-stage gap and transitions; use PGlite by default and a separate PostgreSQL 18 parallel suite; record Neon 18.7 / PGlite version differences; and add plan correction #7 for startup recovery without implementing recovery.
- **Changes:**
  - Added dependencies `pg` `^8.23.1` (resolved 8.23.1), dev `@types/pg` `^8.23.1` and `@electric-sql/pglite` `^0.6.4` (resolved 0.6.4). No migration library.
  - Added `server/src/storage`: database and SQL client interfaces, types, row mappers, error classifier, embedded `0001_initial_storage` migration, transactional advisory-locked migration runner (`runMigrations`) and `npm run db:migrate` CLI, `pg` pool adapter with redacting idle-error handler, and repositories for immutable charge sheets, runs, attempts, retries, judge-stage creation and the daily model-call counter.
  - Schema: `charge_sheets` (immutable, `text[]` ordered lists, length/cardinality/verdict constraints), `runs` (trigger-maintained `is_active` with partial unique active index), `agent_attempts` (append-only, immutable identity/input snapshot/terminal rows, allowed status transitions, new attempts must start `PENDING`, attempt 1 has no retry reference, later attempts require one, one unfinished attempt per agent, judge gate), `model_call_usage` (UTC date key, nonnegative count), and `schema_migrations`.
  - Made `DATABASE_URL` required and validated without printing values; startup validates configuration only and does not connect. Added `db:migrate` script and updated `.env.example`, `README.md` and `AGENTS.md`, including local disposable `postgres:18` parallel-test instructions.
  - Added GitHub Actions `postgres` service using `postgres:18` and `TEST_DATABASE_URL` with fake local password `placeholder_test_password` on the test step.
  - Set Vite/Vitest `envDir: false`; set Vitest test/hook timeout to 60 seconds for slow PGlite WASM startup.
  - Added tests: `tests/storage-charge-sheets.test.ts`, `tests/storage-migrations.test.ts`, `tests/storage-attempts.test.ts`, `tests/storage-runs.test.ts`, `tests/storage-model-call-usage.test.ts`, `tests/storage-postgres-parallel.test.ts`, `tests/env-isolation.test.ts`, `tests/test-database-url.test.ts`, `tests/pg-pool-error.test.ts` and `tests/helpers/*`; updated `tests/config.test.ts` and `tests/health.test.ts` for required `DATABASE_URL`.
  - After Claude Code's review, fixed the three defects without adding a migration: edited `0001_initial_storage` directly to reject any new attempt for an agent with a `COMPLETED` attempt and to validate retry references, next attempt numbers and identical snapshots; updated `retryFailedAttempt` to lock the run row `FOR UPDATE` first, refuse any attempt that is not the agent's latest or not `FAILED` with typed `ATTEMPT_NOT_LATEST`, and serialise concurrent retries; updated the `pg` adapter to attach a safe redacting error listener while a client is checked out, remove it on release and pass any connection error to `release()` to discard the broken client. Added regression tests in `storage-attempts`, `storage-runs` and `pg-pool-error`, plus simultaneous same-attempt and two-different-agent retry cases in the CI parallel suite.
  - Added the final attempt-insertion rules directly to `0001_initial_storage`: a new attempt must start as `PENDING`; attempt 1 must have no `retry_of_attempt_id`; attempts after 1 must have one. Added failing tests first, then adapted existing attempt tests that inserted non-`PENDING` rows directly to insert `PENDING` and reach their target states through allowed updates instead.
  - Updated `docs/DECISIONS.md` with schema, migration, retry, pool-error, quota, testing and version decisions; added the repeated/out-of-order action lesson to `docs/LESSONS.md`; and added recovery correction #7 under step 8 in `docs/PLAN.md`.
  - Saved this prompt as `docs/prompts/06-database.md` and added this audit entry.
- **Verification:**
  - Installed versions checked without `.env`: `@electric-sql/pglite` 0.6.4, `SHOW server_version` = `19.0`; `pg` 8.23.1 and `@types/pg` 8.23.1. Neon PostgreSQL version recorded as 18.7 from the approved plan/context; schema uses features available in both major versions.
  - `npm run typecheck`: passed (`tsc -p tsconfig.server.json --noEmit && tsc -p tsconfig.web.json --noEmit`).
  - `npm test`: final standalone run passed; 15 test files passed, 1 skipped (16 total), 197 tests passed, 8 skipped (205 total). The skipped file is `tests/storage-postgres-parallel.test.ts`, visibly skipped locally because `TEST_DATABASE_URL` is unset; it now includes the simultaneous retry cases. Those true-parallel PostgreSQL tests have not run yet; GitHub Actions will run them in CI.
  - `npm run build`: passed; Vite built `dist/web` assets and TypeScript built the server, with case assets copied to `dist/server/case-assets`.
  - `git diff --check` and `git diff --cached --check`: no whitespace errors (only Git LF-to-CRLF conversion warnings on Windows).
  - No `.env` file was read, printed or edited; no Neon connection or `npm run db:migrate` was run; no commit was made.
- **Failures and how they were handled:**
  - First storage-test runs timed out at Vitest's default 5-second limit while PGlite WASM started. Rerunning with a longer timeout showed the storage behavior passed; raised the Vitest test/hook timeout to 60 seconds without changing assertions, and the full suite passed.
  - The env-isolation child probe failed because top-level await was transformed as CommonJS. Wrapped the probe in an async `main()` function; it passed and confirmed the decoy `.env` and unreachable `DATABASE_URL` were not used.
  - The env-isolation static scan missed `tests/helpers/database.ts` because `readdir` returned the `helpers` directory rather than a file path; changed the scan to include the helper path explicitly.
  - The true-parallel migration test initially expected migration versions after `beforeEach` had already migrated the database; corrected it to drop the schema before launching two concurrent `runMigrations` calls. The parallel suite remains skipped locally and has not yet run in CI.
  - Claude Code's review found three defects; failing regression tests were written and shown failing before the fixes:
    1. Retrying an old failed attempt after a later attempt for that agent had `COMPLETED` (with judges created) was accepted and created a new `PENDING` attempt. Fixed in the repository with a latest-attempt check and typed `ATTEMPT_NOT_LATEST` refusal, and in `0001_initial_storage` by rejecting any new attempt after a `COMPLETED` attempt and validating that a retry references the same agent/run's latest `FAILED` attempt with the next number and original `input_snapshot`.
    2. A second retry while the first was unfinished leaked raw `23505` on `agent_attempts_one_unfinished_idx`. Fixed by locking the run row `FOR UPDATE` at the start of the retry transaction before reading attempt state and returning a typed `ATTEMPT_NOT_LATEST` refusal; the lock order also prevents deadlocks when retrying two different failed agents in one run. Added true-parallel CI tests for both retry cases.
    3. A `pg` client checked out for a transaction had no error listener because `pg-pool` removes its own on checkout, so a dropped connection could crash the process. Fixed with `withCheckedOutPgClient`, which attaches a redacting client error listener during checkout, removes it on release, and passes the connection error to `release()` so the broken client is discarded. Tests cover listener lifecycle, redaction and release error handling.
  - The first post-fix full `npm test` was run concurrently with build and typecheck and timed out three PGlite/startup tests under CPU contention; rerunning `npm test` alone passed all 195 active tests with 8 parallel tests skipped.
  - Final schema-rule regression tests were written first and failed against the prior schema: inserts starting as `RUNNING`, `COMPLETED` or `FAILED` were accepted instead of rejected, and an attempt 1 retry reference raised `agent_attempts_retry_latest_failed` instead of a first-attempt no-retry refusal. After adding the trigger checks to `0001_initial_storage`, the new tests and adapted existing tests pass. An initial new-test setup accidentally created two active runs and hit `runs_one_active_idx`; corrected the setup to use one run.

## Turn 7: build steps 4 and 5 prompts and validation (2026-12-23)

- **Intent:** implement only build steps 4 and 5: profile loading, prompt builders, output schemas and output validators. Profiles are used word for word. An advocate receives only the charge sheet, its own profile and the output format. A judge receives only the charge sheet, four validated advocate outputs, its own profile and the output format, with no way for another judge's result to enter. The main rules come first and the format is stated twice. Validators accept one JSON object with exactly the expected fields, report every broken rule, and never repair, shorten, default or guess a value. Do not commit.
- **Prompt:** `docs/prompts/07-prompts-and-validation.md` (summary of the approved prompt).
- **Agent and model:** OpenCode, DeepSeek V4.1 Flash 1214 Free (`opencode/deepseek-v4.1-flash-free`) did most of the work until the free usage limit stopped that session; OpenCode, SubQ Savant 1.4 Free (`opencode/subq-savant-1.4-free`) finished it.
- **Tools:** Claude Code (Claude Opus 5.6) drafted the prompts and corrections and reviewed the partial work.
- **Commit before the run:** `843097b` ("Merge database storage after review and green parallel tests"); branch `step-4-5-prompts-validation`. The finishing session started with the interrupted session's uncommitted files present, as the student said to expect.
- **Plan approved:** yes, with corrections: neutral verdict and factRefs examples; evidence rules in the charge sheet must be applied but cannot change an agent's role or format; judges decide only the question asked and do not count advocates; each advocate's side is stated; length guidance is not enforced except for the 120-word closing; top rules win over profile text.
- **Changes:**
  - Added `server/src/profiles/index.ts`: fixed advocate and judge registries (IDs, names, advocate sides and case-file paths) and a loader that reads each profile verbatim through the case loader and returns frozen records.
  - Added `server/src/prompting/formats.ts`, `server/src/prompting/build.ts` and `server/src/prompting/index.ts`: advocate and judge output formats with their JSON schemas; advocate prompt from the charge sheet, own profile and format; judge prompt from the charge sheet, all four advocate outputs revalidated and placed in fixed registry order, own profile and format, so no other judge's result can enter; `PromptBuildError` for missing, extra, duplicate or invalid advocate outputs and for a format of the wrong kind; case material serialised as JSON inside one `<case_material>` block with `<`, `>` and `&` escaped, so forged closing tags stay inert.
  - Added `server/src/validation/outputs.ts`: `AdvocateOutput` and `JudgeOutput` types, OpenRouter JSON schemas, word counting and validators for both raw strings and parsed values that report every issue with a field path and never alter the answer.
  - Added `tests/profiles.test.ts`, `tests/prompt-builders.test.ts` and `tests/output-validators.test.ts` (87 tests), including deliberately bad answers.
  - Saved `docs/prompts/07-prompts-and-validation.md`; updated `docs/DECISIONS.md`, `AGENTS.md` and this log. No application code was changed in the finishing session.
- **Verification:**
  - `npm run typecheck`: passed after the 22-error fix below.
  - `npm test`: passed, 18 test files and 284 tests passed, 8 tests in 1 file skipped (the true-parallel PostgreSQL suite without `TEST_DATABASE_URL`); 87 tests are new.
  - `npm run build`: passed.
- **Failures and how they were handled:**
  - Two new tests first failed because of their own setup, not application defects, and the setups were fixed: `tests/profiles.test.ts` "can load from an explicit case directory" failed with `ENOENT` because the temporary case directory's `advocates` subdirectory was written into before it was created; `tests/prompt-builders.test.ts` "use neutral format examples for verdicts and factRefs" failed with `expected 0 to be greater than 0` because its line-based regex found no `factRefs` lines in the inline format text. All 87 new tests passed afterwards.
  - `npm run typecheck` reported 22 `TS2532` "Object is possibly 'undefined'" errors in `tests/output-validators.test.ts` and `tests/prompt-builders.test.ts` under `noUncheckedIndexedAccess`; fixed with non-null assertions on indexed access, without removing or weakening any assertion, without `any` or `@ts-ignore`, and without changing the TypeScript settings.

## Turn 8: build step 6 model client (2026-12-23)

- **Intent:** implement only build step 6: the server-only OpenRouter client, whole-call timeout and simulated client, plus the input snapshot builder and the manual probe command. No workflow, API or screens; no new dependencies; Node's `fetch`. Required: one call makes one request with no automatic retry, the timeout covers reading the body and cancels the request, failures are typed and plain-language, answer text stays unchanged, safe metadata records the model actually used, and the API key never appears in a log, error, failure detail, metadata or snapshot. `OPENROUTER_API_KEY` becomes required to start the server. No live OpenRouter or Neon calls, never open `.env`, no commit.
- **Prompt:** `docs/prompts/08-model-client.md` (approved by the student as the plan for this turn).
- **Agent and model:** OpenCode, SubQ Savant 1.4 Free (`opencode/subq-savant-1.4-free`).
- **Tools:** Claude Code (Claude Opus 5.6) drafted this prompt and also reviewed the result, reproducing two defects with fake responses. It was not used to implement the fixes or run the final checks.
- **Commit before the run:** `a2d1982` ("Merge prompts and validation after review and green CI"); branch `step-6-model-client`; working tree was clean.
- **Plan approved:** yes; the prompt was the approved plan. No conflict with the specification was found.
- **Changes:**
  - Added `server/src/model/types.ts`: `ModelClient.call(InputSnapshot)` returning either the raw answer text with safe metadata or a typed `TIMEOUT`, `RATE_LIMIT`, `PROVIDER_ERROR` or `INVALID_RESPONSE` failure with a plain-language summary and safe details.
  - Added `server/src/model/openrouter.ts`: one `POST` to `https://openrouter.ai/api/v1/chat/completions` with the snapshot's exact model, messages and generation settings, strict JSON schema `response_format` and `provider.require_parameters: true`; whole-call `AbortController` timeout including the body read; failure classification for HTTP errors, 200 bodies with error objects, choice errors, no choices, empty content, refusals and `length` cut-offs; metadata for response ID, model actually used, finish reason, token counts and duration; key redaction in every provider or network message; no logging and no retry.
  - Added `server/src/model/simulated.ts`: scripted `success`, `failure`, `timeout` and `malformed` replies that record every request and fail clearly when the script is exhausted.
  - Added `server/src/model/settings.ts` (endpoint and documented `temperature: 0` generation settings in one place), `server/src/model/snapshot.ts` (`buildInputSnapshot` from the step 4 advocate or judge prompt, output schema, model and settings), `server/src/model/index.ts` and `server/src/model/probe.ts` (`npm run model:probe -- <agent>`, one live call, no database, clearly labelled test output with four labelled sample advocate arguments for judges).
  - After Claude Code's review: `error: null` in the response body or in a choice is treated as absent (any other error value is still a failure); `finish_reason: "error"` returns `PROVIDER_ERROR` and `finish_reason: "content_filter"` returns `INVALID_RESPONSE` with a clear summary, even when text is present; and `MODEL_GENERATION_SETTINGS` now includes `max_tokens: 16000`, which includes the model's reasoning tokens, limits the cost of a runaway answer, and makes a cut-off answer a recorded `length` failure.
  - Made `OPENROUTER_API_KEY` required in `server/src/config.ts` without printing values; added `loadModelConfig` and `loadDatabaseConfig` so the probe needs no database and `npm run db:migrate` needs no model key; changed `server/src/storage/migrate-cli.ts` to use `loadDatabaseConfig`.
  - Changed the output format schema field to `Readonly<Record<string, unknown>>` in `server/src/prompting/formats.ts`; added the `model:probe` npm script.
  - Added `tests/model-openrouter-client.test.ts`, `tests/model-simulated-client.test.ts` and `tests/model-snapshot.test.ts` (28 tests) with an injected `fetch` and a guard proving the real global `fetch` is never called. Updated `tests/config.test.ts` (required key, narrower loaders, startup message, two 15-second limits raised to 60 seconds as instructed) and `tests/health.test.ts` (key added to config). Raised the explicit 30-second limit of the PGlite child-process test in `tests/env-isolation.test.ts` to 60 seconds after it timed out twice under full-suite load.
  - Updated `.env.example`, `AGENTS.md`, `docs/DECISIONS.md`, `docs/LESSONS.md` and this log.
- **Verification:**
  - `npm run typecheck`: passed.
  - `npm test`: final full run passed, 21 test files passed and 1 skipped (22 total), 322 tests passed and 8 skipped (330 total). The skipped file is the true-parallel PostgreSQL suite without `TEST_DATABASE_URL`. The 28 model tests from the first run plus the 6 review regression tests passed, as did the updated config, health and `.env.example` tests.
  - `npm run build`: passed; Vite built `dist/web` and TypeScript built the server, with case assets copied to `dist/server/case-assets`.
  - No live OpenRouter or Neon call was made, no `.env` was opened, and no commit was made.
  - The student later ran two live probes outside this agent run: `z-ai/glm-5.3:free` returned `RATE_LIMIT` (HTTP 429, provider busy), and `z-ai/glm-5.3` returned a VALID Jon Snow argument in 42.6 seconds using 9,488 tokens.
- **Failures and how they were handled:**
  - Claude Code's review reproduced two defects with fake responses. Failing tests were written first and shown failing (6 tests across the client and snapshot files), then the defects were fixed:
    1. `error: null` in the response body or in a choice was treated as `PROVIDER_ERROR`; `finish_reason: "error"` with text present was accepted as a success; and `finish_reason: "content_filter"` with text present was accepted as a success. A null error is now treated as absent (any other error value is still a failure), the `error` finish reason returns `PROVIDER_ERROR`, and `content_filter` returns `INVALID_RESPONSE` with a clear summary.
    2. No output limit was sent, so one runaway answer on the paid model could cost about $1.47 of a fixed $5 key. `max_tokens: 16000` (including reasoning) is now in the documented generation settings, with tests that it reaches both the snapshot and the request body.
  - Two full `npm test` runs failed only on `tests/env-isolation.test.ts` with its explicit 30-second timeout while the PGlite child process ran under full-suite load; the same file passed alone in 7.4 seconds. Raised that explicit limit to 60 seconds without changing any assertion, matching the recorded 60-second PGlite decision, and the next full run passed. Added the lesson.
  - The prompt reported that a 15-second config test timed out during a review on a busy computer; both 15-second limits in `tests/config.test.ts` were raised to 60 seconds with their assertions unchanged, as instructed.

## Turn 9: build steps 7 and 8 workflow, retry and startup recovery (2026-12-23)

- **Intent:** implement only build steps 7 and 8: the advocate and judge workflows, retry, the one-active-run and daily model-call guards, the judge gate and startup recovery, in `server/src/workflow/`, with no HTTP API, screens or new dependencies. Required: validate first; refuse a start with no saved charge sheet, run, attempt or call; save the charge sheet, run and four exact snapshots in one transaction and return while the work continues; claim a call and mark `RUNNING` in one transaction without holding it during a model call; keep every failure on record; create exactly three judge attempts once after four valid advocates; run the three judges independently; set `completed_at` without combining verdicts; retry only the latest failed attempt with its exact snapshot; recover leftover `PENDING`/`RUNNING` attempts and the judge-stage gap at startup without a model call. No live OpenRouter or Neon call, never open `.env`, do not commit.
- **Prompt:** `docs/prompts/09-workflow.md` (the student's prompt, approved as the plan for this turn and saved word for word).
- **Agent and model:** OpenCode, SubQ Savant 1.4 Free (`opencode/subq-savant-1.4-free`).
- **Tools:** Claude Code (Claude Opus 5.6) drafted this prompt, reviewed the result and ran its own fault tests. It was not used to implement the workflow or run the final checks.
- **Commit before the run:** `6d0071a` ("Merge model client after review, live probe and green CI"); branch `step-7-8-workflow`; working tree was clean.
- **Plan approved:** yes; the prompt was the approved plan. No schema change was needed: migration `0001_initial_storage` was not edited and no new migration was added.
- **Changes:**
  - Added `server/src/workflow/types.ts`, `engine.ts` and `index.ts`: `TribunalWorkflow` with `startRun`, `retryAttempt`, `waitForIdle` and `recoverInterruptedRuns`, plus `createTribunalWorkflow`. A start validates the charge sheet, refuses `DAILY_LIMIT` below 7 remaining calls or `ACTIVE_RUN`, then saves the charge sheet, run and four advocate snapshots in one transaction and schedules the work in the background. Attempts claim one call, become `RUNNING` with `provider_call_started_at` in one transaction, then make exactly one call from the stored snapshot. Valid answers become `COMPLETED`; invalid answers become `INVALID_FORMAT` with the unchanged raw answer and every broken rule; model failures keep their code, summary, safe details and metadata. Unexpected errors are caught, logged safely, and finished when the database is reachable. Judges are created once after the gate, and `completed_at` is set only when all three judges complete.
  - Extended `server/src/storage/repositories/attempts.ts` with `claimAttemptCall`, `completeRunningAttempt`, `failRunningAttempt`, `failUnfinishedAttempt`, `createJudgeAttemptsIfReady`, `markRunCompletedIfJudgesCompleted`, `failUnfinishedAttempts` and `listRunsAwaitingJudgeStage`; retries now check the daily limit inside their transaction. Extended `runs.ts` with `startRunWithChargeSheet` and `model-call-usage.ts` with `getTodayModelCallUsage`. Added the shared limit and interruption constants and result types to `server/src/storage/types.ts`.
  - Extended `server/src/model/simulated.ts` with agent-keyed reply queues (`byAgent` and `enqueueFor`) while keeping the ordered script and its exact error message.
  - Wired the workflow and startup recovery into `server/src/index.ts` with the real `OpenRouterClient` and `pg` database; recovery runs before `app.listen`, a database failure stops startup with a safe message, and shutdown closes the database.
  - Added `tests/helpers/workflow.ts` and four workflow suites: `tests/workflow-advocates.test.ts`, `tests/workflow-retry.test.ts`, `tests/workflow-judges.test.ts` and `tests/workflow-recovery.test.ts` (21 tests). They include the complete judge isolation test from `docs/PLAN.md` section 4, staged gating that proves advocates and judges overlap, four calls then three, an invalid advocate blocking all judges, retry history, completed agents never rerunning, every refusal saving nothing, exactly 6 and 7 calls remaining, the limit reached mid-run, each model failure type, an unexpected client error, every recovery state with recovery run twice, and a late finish after recovery. Added a true-PostgreSQL test that the last two advocates finishing together create exactly three judge attempts.
  - Saved `docs/prompts/09-workflow.md`; updated `AGENTS.md`, `docs/DECISIONS.md` and this log.
  - **Review fix (Claude Code review):** Claude Code reviewed steps 7 and 8; isolation, recovery and retries passed its checks, and it reproduced one defect: a short database connection drop could leave a run active forever. Added `server/src/workflow/database-retry.ts` with `withDatabaseRetry` and `isTemporaryConnectionError`: a few increasing, configurable waits totalling 20 seconds by default, repeated only for temporary connection errors and never for constraint or other permanent errors, and never around a model call. Every database step after a model call now uses it: reading the charge sheet, saving a completed or failed result, starting the judge stage, marking the run complete, and recording a failure after a claim error. When a repeated save finds the attempt is no longer `RUNNING`, the workflow reads it again: `COMPLETED` continues to the next stage and `INTERRUPTED` changes nothing. The claim step is not repeated, so a lost reply cannot count two calls or make a second call. `createPgDatabase` now sets a 15-second connection timeout, and the lost line break in `getModelCallUsage` is restored. Added `tests/workflow-database-retry.test.ts` and `tests/workflow-resilience.test.ts` (12 tests) for the three reproduced cases with answers arriving at different times, lost replies for the last advocate and last judge, a permanent error that is not repeated, exactly 7 model calls in each successful case, and a start allowed afterwards; with retries disabled the judge-creation fault test failed with 0 judge attempts instead of 3, and it passes with the fix.
- **Verification:**
  - `npm run typecheck`: passed.
  - `npm test`: passed on the final run, 27 test files passed and 1 skipped (28 total), 355 tests passed and 9 skipped (364 total). The 12 new resilience tests are included. The skipped file is the true-parallel PostgreSQL suite without `TEST_DATABASE_URL`; it now has 9 tests, including the new concurrent judge-creation test, and runs in CI.
  - `npm run build`: passed; Vite built `dist/web` and TypeScript built the server, with case assets copied to `dist/server/case-assets`.
  - No live OpenRouter or Neon call was made, no `.env` was opened, and no commit was made.
- **Failures and how they were handled:**
  - The first `npm run typecheck` reported three errors: `createTribunalWorkflow` was not exported, and one test could not narrow `StartRunOutcome` to its `INVALID_CHARGE_SHEET` branch. Added the factory and made the test check the refusal code explicitly; typecheck then passed. No test assertion was weakened.
  - The new PostgreSQL parallel test was not executed locally because `TEST_DATABASE_URL` is not set; the suite skips visibly as designed and runs in CI against `postgres:18`.
  - One full-suite `npm test` run timed out at 60 seconds on `tests/storage-charge-sheets.test.ts` ("reloads saved charge sheets and runs through a fresh connection") under PGlite load. The same test passed alone in 22.5 seconds and the next full run passed; no test was changed, and this is the known PGlite load issue recorded in `docs/LESSONS.md`.

## Turn 10: build step 9 HTTP API (2026-12-23)

- **Intent:** implement only build step 9: the HTTP API that connects the existing workflow to the website, with request and response types shared by server and web app, plus a development-only simulated entry point. No screens, no new dependencies, no changes to migration `0001`.
- **Prompt:** `docs/prompts/10-api.md` (the student's prompt, approved as the plan for this turn and saved word for word).
- **Agent and model:** OpenCode, SubQ Savant 1.4 Free (`opencode/subq-savant-1.4-free`).
- **Tools:** Claude Code (Claude Opus 5.6) drafted this prompt.
- **Commit before the run:** `3d66c6e` ("Merge trial workflow after fault testing and green CI"); branch `step-9-api`; working tree was clean.
- **Plan approved:** yes; the prompt was the approved plan. No conflict with the specification was found, and migration `0001_initial_storage` was not edited.
- **Changes:**
  - Added `shared/api.d.ts`: the HTTP contract as declaration-only types (charge sheet, limits, case info, safe error body, attempt and run views, audit view, accepted responses), imported by the server and re-exported for the web app in `web/src/api/types.ts`. It emits no runtime code.
  - Added `server/src/http/` (`api.ts`, `case-info.ts`, `errors.ts`, `types.ts`, `views.ts`, `index.ts`): `GET /api/case`, `POST /api/runs`, `GET /api/runs/:id`, `POST /api/attempts/:id/retry`, `GET /api/attempts/:id` and the existing `GET /api/health`. Run views list all seven agents in fixed order with full attempt history, broken rules, `canRetry` and a result only for COMPLETED attempts; the audit view returns the exact input, raw answer, provider metadata and failure details. No endpoint returns a majority, count, winner, ranking or combined verdict.
  - Rewrote `server/src/app.ts`: `createApp` now receives the workflow and database (and config), sets `Cache-Control: no-store` on every `/api` response, enables no cross-origin access, returns JSON 404 for unknown `/api` paths, serves `index.html` for non-API GET paths without a file extension, uses a 1 MiB JSON body limit, removes the built-in `text/plain` parser, maps malformed JSON, empty JSON, wrong content type and oversized bodies to clear 4xx errors, and turns unexpected errors into a safe 500 with a log line containing only the method and route pattern.
  - Added `getActiveRunId` to `server/src/storage/repositories/runs.ts` so a `409` names the active run.
  - Exported `CHARGE_SHEET_TEXT_LIMITS` from the charge-sheet validator and added `philosophicalBasis` (Kant, Mill, Arendt) to `JUDGE_INFO` for `GET /api/case`.
  - Moved the simulated model client from `server/src/model/simulated.ts` to `tests/support/simulated.ts`, removed its export from the model index and updated test imports. Added `scripts/clean-server-build.mjs` so `build:server` removes `dist/server` before compiling.
  - Added `scripts/dev-simulated.ts` and `npm run dev:simulated`: the real API plus Vite web app, in-memory PGlite, delayed scripted answers, and the scenarios `all-succeed`, `advocate-retry`, `judge-retry`, `all-advocates-fail` and `daily-limit`. It never reads `.env` and is excluded from the production build.
  - Set `maxWorkers: 4` in `vitest.config.ts`; added `shared/**/*.d.ts` and `scripts/**/*.ts` to the server TypeScript project and `shared/**/*.d.ts` to the web project.
  - Added `tests/api.test.ts` (14 HTTP tests over the simulated client and PGlite) and `tests/production-imports.test.ts`; updated `tests/health.test.ts` for the new `createApp` signature without changing its assertions.
  - Updated `AGENTS.md`, `README.md`, `docs/DECISIONS.md` and this log.
- **Verification:**
  - `npm run typecheck`: passed.
  - `npm test`: passed, 29 test files passed and 1 skipped (30 total), 372 tests passed and 9 skipped (381 total), total duration 138.52 seconds with `maxWorkers: 4`. The skipped file is the true-parallel PostgreSQL suite without `TEST_DATABASE_URL`.
  - `npm run build`: passed; Vite built `dist/web` and TypeScript built `dist/server`, with case assets copied. A scan of `dist/server` found no `SimulatedModelClient` and no PGlite reference.
  - No live OpenRouter or Neon call was made, `.env` was not opened, and no commit was made.
- **Failures and how they were handled:**
  - The first API test run failed one assertion: a `text/plain` POST returned `400` (charge-sheet validation of the text body) instead of `415`, because Fastify accepts `text/plain` by default. Removed the `text/plain` content-type parser in `createApp`; the same assertion then passed with a clear `415`. No assertion was changed.
  - After the first successful build, `dist/server/model/simulated.js` was still present from an older build because `tsc` does not clean its output directory. Added `scripts/clean-server-build.mjs` to `build:server`; the rebuilt output contains no simulated client.

## Template for later turns

- **Intent:**
- **Prompt:** link to the file in `docs/prompts/`
- **Agent and model:**
- **Commit before the run:**
- **Plan approved:** yes or no, and any corrections
- **Changes:**
- **Verification:** which acceptance criteria were checked, how, and the result
- **Failures and how they were handled:**
