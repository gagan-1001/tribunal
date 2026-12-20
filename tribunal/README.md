# Tribunal

Tribunal puts one hard decision before a panel of language-model agents. Four advocates argue it, two on each side. Three judges then rule separately, each from a different principle. The verdicts are shown side by side and never combined: the final judgment stays with the user.

The first case is TRB-JS-001: was Jon Snow justified in killing Daenerys Targaryen?

**Status, 20 December 2026:** specification and context are drafted. No application code exists yet. It will be built by directing the coding agent [OpenCode](https://opencode.ai).

## Where to find things

| File | What it holds |
|---|---|
| [SPECIFICATION.md](SPECIFICATION.md) | What the Tribunal must do, and how each requirement is checked |
| [AGENTS.md](AGENTS.md) | The context file OpenCode reads at the start of every session |
| [docs/case/](docs/case/) | The charge sheet, advocate profiles and judge profiles, from the course's case asset pack |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Decisions made, with reasons, and decisions still open |
| [docs/AUDIT_LOG.md](docs/AUDIT_LOG.md) | Each turn of work: intent, context, plan, changes and checks |
| [docs/prompts/](docs/prompts/) | The instructions given to OpenCode |

Course project for Agentic Software Engineering, Plaksha University.
