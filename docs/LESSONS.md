# Lessons

One rule per line, added only from failures recorded in `docs/AUDIT_LOG.md`.

- Configure the test runner's root and include pattern explicitly so `npm test` discovers `tests/**/*.test.ts` from the repository root.
- Assert exact messages or structured fields, not incidental substrings such as `"0"` inside a longer number.
- Do not use PowerShell automatic variables such as `$home` in scripts.
- Check the dev server at the host it actually binds (`localhost`, including IPv6) rather than assuming `127.0.0.1`.
- Give test parsers and fixtures types that match the documented data shape, and run `npm run typecheck` before `npm test`.
- Run nontrivial Node checks from a script file instead of an inline PowerShell `node -e` string whose quotes PowerShell may strip.
- Test repeated and out-of-order actions, not only the expected sequence.
- Set an explicit 60-second or longer timeout on tests that start PGlite in a child process; the global timeout does not override a shorter per-test limit, and full-suite load can exceed 30 seconds.
- Repeat idempotent database steps after temporary connection errors, but never repeat a claim or a model call, and re-read the saved row when a reply may have been lost.
- Give each run its own simulated model client: an agent-keyed script is consumed by the first run, so a second run fails with unexpected errors.
- When the provider schema loses keywords, rewrite only the schema assertions; keep every validator assertion that checks the enforced rule.
