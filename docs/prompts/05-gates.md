Read AGENTS.md, docs/PLAN.md and docs/DECISIONS.md. This turn adds quality gates and tidies the context. Do not start build step 3. Do not change application code, SPECIFICATION.md or docs/case/. Add no dependencies. Do not commit.

First show me a short plan and wait for my approval. Then:

1. Save this prompt as docs/prompts/05-gates.md.
2. Add a tracked pre-commit hook in .githooks/pre-commit that works with Git for Windows. It refuses the commit if a staged file contains something shaped like an OpenRouter key or a database URL with a real password, if .env is staged, or if the typecheck or tests fail. It names the file but never prints the secret. Obvious fake values in tests and .env.example must still pass.
3. Add a GitHub Actions workflow that runs npm ci, typecheck, tests and build on every push and pull request. It needs no secrets.
4. Add docs/LESSONS.md, one line per lesson, written as a rule to follow. Start only with lessons already recorded as failures in docs/AUDIT_LOG.md.
5. Edit AGENTS.md: correct the outdated status of step 2, give each rule a short reason, remove detail that only repeats docs/PLAN.md, and link docs/LESSONS.md. Add these working rules: one branch per step; write tests from the specification before the code; never change a test just to make it pass; a new idea mid-task is noted, not built. Keep it under 100 lines and drop no existing rule.
6. Add the gate decision to docs/DECISIONS.md and a Turn 5 entry to docs/AUDIT_LOG.md.

Prove the hook works: run it against a staged fake key, a staged .env and a failing test, show that each is refused, then remove those test files. Report real results, including failures.
