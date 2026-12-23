Read AGENTS.md, docs/LESSONS.md, SPECIFICATION.md (sections 7.4 to 7.7, 10.3 and 12) and build step 6 in docs/PLAN.md. Implement only build step 6: the server-only OpenRouter client and a simulated client. No workflow, API or screens. No new dependencies; use Node's fetch.

This prompt is the approved plan, so you do not need to wait for approval. If something conflicts with the specification or is unclear, stop and ask.

Client:
- One small interface that takes a saved InputSnapshot and returns either a raw answer with safe metadata or a typed failure. The real and simulated clients both implement it.
- Send exactly the snapshot's messages, model ID, schema and generation settings to OpenRouter's chat completions endpoint, using strict JSON schema output, and require providers that support it. Never switch to another model.
- One call makes one request. No automatic retry: every retry must be a recorded attempt.
- The time limit (MODEL_CALL_TIMEOUT_MS) covers the whole call, including reading the response body, and cancels the request.
- Failure types: TIMEOUT, RATE_LIMIT, PROVIDER_ERROR, INVALID_RESPONSE. Each has a plain-language summary for the user and safe details. Treat these as failures even when HTTP status is 200: an error object in the body or in the choice, no choices, empty content, a refusal, and an answer cut off by the length limit.
- Return the answer text unchanged. Do not parse or validate it here; the step 5 validators do that.
- Keep safe metadata when available: response ID, the model actually used, finish reason, token counts and duration. If the model used differs from the one requested, record it.
- The API key never appears in a log, error, failure detail, metadata or snapshot, even if the provider repeats it in an error message.
- OPENROUTER_API_KEY becomes required to start the server, with a message that never shows a value.

Snapshot: add one function that builds an InputSnapshot from the step 4 prompts, the output schema, the configured model and documented generation settings kept in one place.

Manual check: add "npm run model:probe -- <agent>", which makes exactly one live call for one agent, then prints the raw answer, the validation result, the model used, tokens and duration. It never prints the key, does not use the database, and says clearly that it is a test and not a Tribunal result. For a judge, use four clearly labelled sample advocate arguments. Do not run it yourself; I will.

Tests, written from the specification first:
- Use a local HTTP server or a replaced fetch, with zero real network calls, and prove that.
- Cover: success; every failure type above; a body that stalls after the headers; malformed JSON; a different model returned; a fake key repeated in an error; exactly one request per call; and the exact request body sent.
- The simulated client records every request and can return scripted success, failure, timeout and malformed answers.
- Raise the two 15-second limits in tests/config.test.ts to 60 seconds. One timed out during a review while the computer was busy; do not change the assertions.

Records: save this prompt word for word as docs/prompts/08-model-client.md. Add the Turn 8 audit entry, naming SubQ Savant 1.4 Free as the model and noting under Tools that Claude Code (Claude Opus 5.6) drafted this prompt. Update docs/DECISIONS.md, .env.example and the current state and commands in AGENTS.md, including that steps 4 and 5 are merged.

Run the typecheck, tests and build one after another. Show the real output and git status. Do not commit, never open .env, and make no live calls to OpenRouter or Neon.
