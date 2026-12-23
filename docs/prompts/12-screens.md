Read AGENTS.md, docs/LESSONS.md, SPECIFICATION.md (especially sections 3.3, 7 and 9), docs/PLAN.md steps 10a to 10c, shared/api.d.ts and scripts/dev-simulated.ts. Build all the screens (step 10) in web/src. This prompt is the approved plan. If something conflicts or is unclear, stop and ask.

Limits
- Use the existing API. Do not change the server, database, prompts, case files or validators. If the API lacks something, stop and tell me.
- No new runtime dependencies: no router, UI kit, web fonts or external images. Approved dev dependencies for component tests only: jsdom, @testing-library/react, @testing-library/user-event.
- The browser only displays state and sends user actions. It never decides which agent runs.
- Show all model text as plain text, never as HTML.

Pages (real URLs that survive a reload and the Back button)
1. / Introduction: name, purpose, the four advocates and three judges, that the final judgment belongs to the user, a main button to review the case, and recent trials from GET /api/runs showing version, title, state and time, but no verdicts.
2. /case Charge sheet: every field from GET /api/case, prefilled and editable, with the exact notice from the API clearly visible. Allowed verdicts are fixed. List items can be added and removed within the API's limits. A clear Version 1 / Version 2 choice shows each version's description and the model for each participant. The start button names the chosen version and cannot be pressed twice.
   - On a 400, show each message beside its field and item, move focus to a summary, and keep everything the user typed.
   - For ACTIVE_RUN, link to the active trial. For DAILY_LIMIT, show the message. Never clear the form.
3. /runs/:id Trial: the case question first, then the version and current state, progress for all seven agents, the advocate arguments, the three verdicts, and the final user judgment. The charge sheet used can be opened and read.

Trial page rules
- Fetch about every 2 seconds while the run is active, never overlapping requests, and stop when it is not active. Resume after a retry or reload. If a fetch fails, keep the last state on screen, say the connection was lost and keep trying.
- Say which stage is running, and that a real trial can take several minutes.
- Show NOT_STARTED, PENDING, RUNNING, COMPLETED and FAILED with words, not only colour. Only COMPLETED may look finished: "Completed and validated".
- Each advocate card: name, side, model, position, three points with their fact numbers, strongest objection and answer, doubt, closing. Group Defense and Prosecution so they are easy to compare.
- Each judge section: name, philosophical basis, model, verdict, main principle, all reasons with fact numbers, objection and answer, doubt. Show the three side by side on wide screens and stacked on small ones. Give JUSTIFIED and NOT JUSTIFIED equal visual weight, with no green/red or right/wrong meaning.
- Fact numbers must let the user read the fact from this run's own charge sheet.
- Show the requested model, and the used model as well when it differs.
- A failure shows its message and broken rules, and never a verdict or a blank result. Earlier failed attempts stay visible after a retry succeeds.
- Show Retry only when canRetry is true, and explain refusals. If an advocate failed, say that the judges cannot start until all four advocates succeed. Say clearly when a run has stopped incomplete.
- Never show a count, majority, winner, ranking, average or combined conclusion, including in recent trials.
- End with a clear statement that these are three independent judgments and the final decision belongs to the user. Do not suggest which is right.

Every page also needs loading, empty, error and not-found states. The first load may take about a minute because the free server sleeps, so say so if loading takes over 5 seconds.

Design: serious and calm, like a court record, with a strong heading style and generous spacing. The next action must be obvious. It must work at 360 px width with no sideways scrolling, by keyboard, with visible focus, labelled fields, good contrast, polite announcements of status changes, and respect for reduced motion. Do not use images or likenesses from the series.

Tests first, with a mocked fetch: every item in "Trial page rules"; field errors that keep typed values; the exact notice; the correct version being sent; ACTIVE_RUN and DAILY_LIMIT; double-click starting only one run; polling that stops, resumes and survives a failed fetch; model text containing HTML shown as text; three separate judge sections with no combined result. Existing tests must still pass unchanged.

Then start dev:simulated for each scenario, confirm the pages and API respond, and stop it. Say honestly what you could not check in a real browser.

Records
- Save this prompt word for word as docs/prompts/12-screens.md. Add the Turn 12 audit entry naming the model you are running on (Tools: Claude Code, Claude Opus 5.6, drafted this prompt).
- Add to the Turn 11 entry and docs/DECISIONS.md: after the schema was simplified, the student ran live probes on 2026-12-23 and both qwen/qwen3.7-plus (62 s) and minimax/minimax-m3 (10 s) returned valid answers, so all seven version 2 models have returned a valid answer in a live probe.
- Update AGENTS.md, README.md and docs/DECISIONS.md, including the new dev dependencies and that the two-version backend is merged.

Run the typecheck, tests and build one after another. Show the real output and git status. Do not commit, never open .env, and make no live OpenRouter or Neon calls.
