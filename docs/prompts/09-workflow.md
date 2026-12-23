Read AGENTS.md, docs/LESSONS.md, SPECIFICATION.md sections 7 and 12, and docs/PLAN.md sections 2 to 5, including recovery correction #7. Implement build steps 7 and 8 together: the advocate workflow, judge workflow, retry and startup recovery, in server/src/workflow/. No HTTP API, no screens, no new dependencies.

This prompt is the approved plan. If something conflicts with the specification or is unclear, stop and ask. Migration 0001 is already applied to Neon: never edit it. If the schema must change, add a new migration and tell me.

Starting a run:
- Validate the charge sheet, then refuse clearly if another run is active or fewer than 7 model calls remain today (UTC). A refusal saves nothing: no charge sheet, run, attempt or model call.
- Save the charge sheet, run and four advocate attempts with exact input snapshots in one transaction. Return the run straight away and continue the work in the background. Also expose a way for tests to wait until the work is finished.

Executing an attempt:
- Before each call, atomically claim one daily call. If refused, mark the attempt FAILED with code DAILY_LIMIT and "Daily model call limit reached", and make no call.
- In one transaction, claim the call, mark the attempt RUNNING and set provider_call_started_at. Then make exactly one call using the stored snapshot. Never hold a database transaction open during the model call.
- Validate with the step 5 validators. Valid: COMPLETED. Invalid: FAILED with code INVALID_FORMAT, the unchanged raw answer and every broken rule. Model failures keep their code, summary, safe details and metadata.
- An unexpected error must not crash the server, cause an unhandled rejection or leave an attempt PENDING or RUNNING when the database is reachable. Log a safe message with no secrets.

Stages:
- The four advocates run at the same time. One failure does not stop the others.
- Judges are created only when all four advocates are COMPLETED, exactly once, even if the last two finish together. Lock the run row, check, and insert all three in one transaction. Build the judge inputs from the saved validated outputs.
- The three judges run at the same time, each using only its own snapshot. One failure does not affect the others.
- Set runs.completed_at when all three judges are COMPLETED. Never calculate a majority, count, winner or combined verdict.

Retry:
- Retry only the failed attempt, with its exact snapshot, as a new attempt. Refuse clearly if another run is active, the daily limit is reached, or the attempt is not that agent's latest FAILED one. A refusal creates no attempt.
- Several failed agents in the same run can be retried at the same time.
- If a retried advocate completes the set, the judges start. A retried judge never sees another judge's result.

Startup recovery, run before the server accepts requests:
- Mark leftover RUNNING and PENDING attempts FAILED with code INTERRUPTED and summary "Failed: interrupted". Leave finished attempts unchanged.
- If all four advocates completed but no judges exist, create the three judge attempts and mark them INTERRUPTED too, so the user can retry them. Recovery never makes a model call.
- Running it twice is safe. If an old server process later tries to finish an interrupted attempt, handle that quietly without changing the record.
- Connect recovery and the workflow in server/src/index.ts with the real client. If the database cannot be reached at startup, stop with a safe message.

Tests first, from the specification, using the simulated client and PGlite:
- The complete judge isolation test in docs/PLAN.md section 4.
- Four calls then three; proof that advocates overlap and judges overlap; one invalid advocate blocks all judges; retry keeps attempt 1; completed agents never run again; every refusal saves nothing; exactly 6 and 7 calls remaining; the limit reached mid-run; each model failure type; an unexpected error; every recovery state, including recovery run twice; a late finish after recovery.
- Add to the PostgreSQL parallel suite: the last two advocates finishing together create exactly three judge attempts.
- If the simulated client needs replies chosen by agent instead of by order, extend it without breaking its tests.

Records: save this prompt word for word as docs/prompts/09-workflow.md. Add the Turn 9 audit entry (model: SubQ Savant 1.4 Free; Tools: Claude Code, Claude Opus 5.6, drafted this prompt). Update docs/DECISIONS.md and the current state in AGENTS.md. Also add to Turn 8 that the student ran two live probes: z-ai/glm-5.3:free returned RATE_LIMIT (429, provider busy), and z-ai/glm-5.3 returned a VALID Jon Snow argument in 42.6 seconds using 9,488 tokens. Record the decision to use z-ai/glm-5.3 on Render because the free version has one provider and is listed to expire on 2027-01-07.

Run the typecheck, tests and build one after another. Show the real output and git status. Do not commit, never open .env, and make no live calls to OpenRouter or Neon.
