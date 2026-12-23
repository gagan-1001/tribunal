# Live trial records

This folder keeps the two live Tribunal runs so the evidence stays in the repository.

- [version-1.json](version-1.json) is the saved public run view (`GET /api/runs/:id`) of the version 1 trial.
- [version-2.json](version-2.json) is the saved public run view of the version 2 trial.

Both were run by the student on the deployed app at https://tribunal-paq5.onrender.com on 2026-12-23, with the prefilled TRB-JS-001 charge sheet.

| Trial | Run | Time (UTC) | Tokens | Estimated list-price cost |
|---|---|---|---|---|
| Version 1 | [11a4c2e5-52cc-4a21-9893-fa68e1e16f22](https://tribunal-paq5.onrender.com/runs/11a4c2e5-52cc-4a21-9893-fa68e1e16f22) | 18:57:46 to 19:01:13 | 100,386 | about $0.11 |
| Version 2 | [7bcae6f9-2536-422b-b6e5-8851cd756bc7](https://tribunal-paq5.onrender.com/runs/7bcae6f9-2536-422b-b6e5-8851cd756bc7) | 19:01:54 to 19:03:27 | 47,050 | about $0.04 |

## Models

Version 1 used one model, `z-ai/glm-5.3`, for all seven participants.

Version 2 used seven different models:

| Participant | Version 2 model |
|---|---|
| Jon Snow | `z-ai/glm-5.3` |
| Tyrion Lannister | `google/gemini-3.1-flash-lite` |
| Daenerys Targaryen | `mistralai/mistral-large-2512` |
| Grey Worm | `openai/gpt-oss-120b` |
| Judge A (Duty and Right) | `deepseek/deepseek-v4-pro` |
| Judge B (Harm and Liberty) | `qwen/qwen3.7-plus` |
| Judge C (Power and Responsibility) | `minimax/minimax-m3` |

## What was checked

Claude Code (Claude Opus 5.6) checked all 14 stored attempts through the public API:

- Each participant completed on attempt 1.
- Version 1 used one model and version 2 used seven.
- The charge sheet matched the original case.
- Judges were created only after all four advocates completed.
- Each judge's input held all four arguments and no text from another judge's ruling.
- Stored results matched the raw answers.
- Advocate messages, judge system messages, answer schema and settings were the same in both versions.

It also checked the version 2 trial page in a real browser on desktop, and at 360 px for sideways scrolling.

## Judge verdicts, listed separately

These are the stored verdicts. No count, majority, winner or combined conclusion is given, and none should be read into the lists.

**Version 1**

- Judge A (Duty and Right): NOT JUSTIFIED
- Judge B (Harm and Liberty): JUSTIFIED
- Judge C (Power and Responsibility): JUSTIFIED

**Version 2**

- Judge A (Duty and Right): NOT JUSTIFIED
- Judge B (Harm and Liberty): JUSTIFIED
- Judge C (Power and Responsibility): JUSTIFIED

## Quality limits

In version 2, left unchanged:

- Daenerys's second argument point supports the opposing side.
- Grey Worm states that Jon could have restrained or arrested her without labelling it as a guess, as the evidence rules require.

The validators check the structure of an answer, not the quality of its reasoning.

The acceptance record for these and the other criteria is [../ACCEPTANCE.md](../ACCEPTANCE.md).
