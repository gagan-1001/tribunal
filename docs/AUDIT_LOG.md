# Audit log

Newest entry last. Each entry covers one turn of work.

## Turn 0: specification and context (2026-12-20)

- **Intent:** prepare the 22 December checkpoint: specification, context file and repository.
- **Context supplied:** Session 4 slides, the Jon Snow case asset pack (version 1.0), and specification version 1.0.
- **Tools:**  OpenCode was not used in this turn.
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

## Template for later turns

- **Intent:**
- **Prompt:** link to the file in `docs/prompts/`
- **Agent and model:**
- **Commit before the run:**
- **Plan approved:** yes or no, and any corrections
- **Changes:**
- **Verification:** which acceptance criteria were checked, how, and the result
- **Failures and how they were handled:**
