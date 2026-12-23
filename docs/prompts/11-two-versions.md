Read AGENTS.md, docs/LESSONS.md, SPECIFICATION.md and docs/PLAN.md. The professor has changed the assignment. The updated asset pack adds exactly one paragraph and changes nothing else:

"Two versions: Build the Tribunal in 2 versions. In version 1, the same LLM plays all 7 participants: the 4 advocates and the 3 judges. In version 2, each of the 7 participants is played by a different LLM, so you use 7 LLMs. Everything else is the same in both versions: the charge sheet, the profiles, the sequence and the output formats."

Both versions must be in this repository and the same deployed application. Implement this in the backend only, with no screens and no new dependencies. This prompt is the approved plan. If something conflicts or is unclear, stop and ask.

1. Specification first
- Add the paragraph word for word to docs/case/protocol-and-output-formats.md after "Sequence". Change no other case file.
- Update SPECIFICATION.md to version 1.4: the two versions, the model table, new acceptance criteria and a change-record row. Update docs/PLAN.md, including its old statements about the approved model.
- New criteria: AC-23, version 1 uses exactly one model for all seven participants; AC-24, version 2 uses seven different models, one each; AC-25, both versions use the same charge sheet, profiles, sequence, prompts and output formats, and differ only in the model.

2. Models, in one documented server file
- Version 1: OPENROUTER_MODEL for all seven. Change its default to z-ai/glm-5.3, because the free version was too busy in a live test and is listed to expire on 2027-01-07.
- Version 2: jon-snow z-ai/glm-5.3; tyrion-lannister google/gemini-3.1-flash-lite; daenerys-targaryen mistralai/mistral-large-2512; grey-worm openai/gpt-oss-120b; judge-a deepseek/deepseek-v4-pro; judge-b qwen/qwen3.7-plus; judge-c minimax/minimax-m3.
- Stop startup with a clear message if version 2 does not have seven different models.
- Never replace a failed model with another one. A retry uses the same stored snapshot and model.

3. Database
- Add a new migration 0002 that gives runs a required version limited to 1 or 2, default 1 so existing rows and the currently deployed code keep working. The version cannot change after the run is created. Never edit migration 0001.

4. Workflow and API
- POST /api/runs takes { "version": 1 or 2, "chargeSheet": {...} }. A missing or wrong version gives a clear 400 naming the field and saves nothing.
- GET /api/case returns both versions with a short description and the model for each participant.
- GET /api/runs/:id returns the version and, for each agent, the model requested and the model actually used.
- Add GET /api/runs: the 20 newest runs with ID, version, title, stage, active state and times, and no verdicts. It lets the user find a version 1 and a version 2 trial to compare.
- The one-active-run rule and the daily limit cover both versions together.

5. Answer schema
- Live tests showed some providers reject schema keywords. MiniMax's provider returned: Unimplemented keys: ["uniqueItems"]. Qwen returned 400 without a reason.
- Send all models in both versions the same simpler schema, using only type, properties, required, additionalProperties, items and enum. Remove every other keyword.
- The validators in server/src/validation/outputs.ts must still enforce every rule exactly as now. Do not weaken them or their tests.
- When a provider returns an error, also keep its name and its own error text in the safe details, shortened and with keys redacted.

6. Fixes from the step 9 review
- canRetry is wrongly false for other failed agents in the same run while one of them is being retried. It must be false only when a different run is active, the daily limit is reached, or the attempt is not the latest FAILED one.
- In dev:simulated, a second run fails because the scripted answers are used up. Make answers available for every run, and make them realistic in length and content, with different wording for each agent and version.

7. Probe
- Support "npm run model:probe -- judge-b --version 2", which uses that participant's configured model. Version 1 is the default.

Tests first:
- Version 1 sends exactly one distinct model across seven calls; version 2 sends exactly seven, each to the right participant.
- For the same charge sheet, the advocates' snapshots in both versions are identical apart from the model ID and stored charge sheet ID. With identical advocate outputs, the judges' snapshots are too.
- A version 2 retry keeps its model; judge isolation holds in version 2; migration 0002 works on a database that already has 0001 and saved runs; the schema contains only the allowed keywords; and both fixes in section 6.

Records: save this prompt word for word as docs/prompts/11-two-versions.md. Add the Turn 11 audit entry naming the model you are running on (Tools: Claude Code, Claude Opus 5.6, compared the two asset packs and drafted this prompt). Record the live test results: Gemini, Mistral, GPT-OSS and DeepSeek returned valid answers; Qwen and MiniMax returned HTTP 400. Update docs/DECISIONS.md, README.md, .env.example and AGENTS.md, including that step 9 is merged.

Run the typecheck, tests and build one after another. Show the real output and git status. Do not commit, never open .env, make no live calls, and do not run the migration against Neon.
