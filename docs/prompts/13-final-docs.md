Read AGENTS.md, SPECIFICATION.md, docs/PLAN.md step 11, docs/AUDIT_LOG.md, docs/DECISIONS.md and docs/trials/. This is the final documentation step. Change documents only: no code, tests, dependencies, case files, or files in docs/trials. This prompt is the approved plan. If something conflicts or is unclear, stop and ask. State only what the repository or this prompt supports, and never invent evidence.

Facts to record
- Step 10 is merged to main in e372c64 with green CI and is live.
- The student ran both live trials at https://tribunal-paq5.onrender.com:
  Version 1: /runs/11a4c2e5-52cc-4a21-9893-fa68e1e16f22, 2026-12-23 18:57:46 to 19:01:13 UTC, 100,386 tokens, estimated list-price cost about $0.11.
  Version 2: /runs/7bcae6f9-2536-422b-b6e5-8851cd756bc7, 2026-12-23 19:01:54 to 19:03:27 UTC, 47,050 tokens, estimated list-price cost about $0.04.
- Claude Code (Claude Opus 5.6) checked all 14 stored attempts through the public API. Each participant completed on attempt 1. Version 1 used one model and version 2 used seven. The charge sheet matched the original case. Judges were created only after all four advocates completed. Each judge's input held all four arguments and no text from another judge's ruling. Stored results matched the raw answers. Advocate messages, judge system messages, answer schema and settings were the same in both versions. It also checked the version 2 trial page in a real browser on desktop, and at 360 px for sideways scrolling.
- Quality limits in version 2, left unchanged: Daenerys's second point supports the opposing side, and Grey Worm states that Jon could have restrained or arrested her without labelling it a guess, as the evidence rules require. The validators check structure, not the quality of the reasoning.

Tasks
1. README.md: rewrite it for a professor opening the repository for the first time. Start with what it is, the live link (the first load may take about a minute), how to try it, both versions with their model table, and links to both trials. Then how independence and failures are handled, a short architecture overview, setup, commands, tests, known limits, how it was built (OpenCode wrote the application code; Claude Code drafted prompts and reviewed; the student directed, approved, committed, deployed and ran the live trials), and where to find the audit trail. Remove the outdated status history.
2. docs/ACCEPTANCE.md: one row for each of AC-01 to AC-25 with the result, evidence (test file, saved trial or browser check) and how to repeat the check. Mark anything not fully checked honestly, including screen readers and a complete keyboard pass.
3. docs/trials/README.md: what the two files are, when they ran, the models, the facts and quality limits above. List each judge's verdict separately, with no count, majority, winner or combined conclusion.
4. AGENTS.md: replace the long "Current state" paragraph with a short, current one. Keep every rule and command.
5. SPECIFICATION.md section 15 and the Open section of docs/DECISIONS.md: show what was decided and link to the reason. Change no requirement. Update docs/PLAN.md to show step 11's state.
6. Save this prompt word for word as docs/prompts/13-final-docs.md. Add the Turn 13 audit entry naming the model you are running on. Add the live trials to the records. State plainly that turns 2 to 4 have no saved prompt file, and do not recreate them.

Check that every relative link in the changed documents points to a real file. Run the typecheck, tests and build, and show the real output and git status. Do not commit, never open .env, and make no live calls.
