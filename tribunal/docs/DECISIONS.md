# Decisions

## Made

| Date | Decision | Reason |
|---|---|---|
| 2026-12-20 | The context file is `AGENTS.md` | OpenCode loads this file name automatically |
| 2026-12-20 | The case text is stored as separate files in `docs/case/` | A profile can change without touching anything else, and each agent can be given only its own profile |
| 2026-12-20 | Tests use simulated model answers | One run takes 7 of the 50 free OpenRouter requests allowed per day |

## Open

To be settled from OpenCode's first plan (`docs/prompts/01-plan.md`). The limits each choice must respect are in section 15 of the specification.

- Frontend and backend framework
- Database
- Hosting provider
- OpenRouter model for advocates and judges
- Parallel or sequential agent calls
- Time limit for one agent call
