# Prompt 01: plan the application

Run in OpenCode with the Plan agent, after committing.

---

Read AGENTS.md, SPECIFICATION.md, docs/DECISIONS.md and everything in docs/case/. Do not write application code.

Propose a plan for building the Tribunal by 24 December 2026, 23:59. I am one student with no budget, so hosting, database and models must be free.

Give me:

1. A recommended stack, database and host, with one reason for each. Show how each respects the constraints in section 15 of the specification.
2. The modules, and what each is responsible for.
3. The data stored for a charge sheet, a run and an agent attempt, including failed attempts and the exact input each agent received.
4. How the design prevents a judge from receiving another judge's ruling, and how a test proves it.
5. Ordered build steps, each small enough to review and commit separately. For each, name the acceptance criteria it meets and how I check them.
6. Anything in the specification that is unclear, contradictory or risky. Ask me; do not assume.
