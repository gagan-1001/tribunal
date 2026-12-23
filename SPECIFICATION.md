# Tribunal — Product and Functional Specification

**Project:** Tribunal  
**Course:** Agentic Software Engineering (ASE26)  
**Case ID:** TRB-JS-001  
**Version:** 1.4

---

## 1. Project overview

### 1.1 Purpose

Tribunal is a web application that presents a decision for examination by a panel of language-model agents.

The panel consists of:

- Four advocates: two defending the decision and two prosecuting it.
- Three judges: each independently evaluates the arguments and returns a reasoned verdict.

The application must preserve the independence of the judges. It must display all three verdicts separately and must never combine them into one AI-generated conclusion.

The user retains responsibility for the final judgment.

### 1.2 Problem being addressed

A single AI-generated answer can encourage users to accept one conclusion without examining competing arguments.

Tribunal addresses this by presenting multiple structured arguments and independent judgments. Different judges apply different principles, so their conclusions may disagree.

The application should help the user understand:

- Why each advocate supports their position.
- What evidence and reasoning support each argument.
- Why each judge reaches their verdict.
- What uncertainty or objection could change a judge's conclusion.

### 1.3 Initial case

The initial case is TRB-JS-001, concerning Jon Snow's killing of Daenerys Targaryen.

**Question:** Was Jon Snow justified in killing Daenerys Targaryen on purpose? Judge this by what he knew at that moment, and by what he could sensibly expect to happen next.

The case is based exclusively on the HBO television series up to and including Season 8, Episode 6, "The Iron Throne."

The supplied case asset pack is the authoritative source for the charge sheet, agreed facts, advocate profiles and judge profiles. Its text is stored in `docs/case/`, one file per asset.

### 1.4 Intended users

The primary user is a person who wants to examine a decision through structured opposing arguments and independent judgments.

The interface must be understandable to someone encountering Tribunal for the first time, without requiring them to understand the internal agent architecture.

---

## 2. Project goals

The application must:

1. Accept a charge sheet in the agreed format.
2. Run four advocates independently.
3. Collect and validate all four advocate arguments.
4. Run three judges independently.
5. Ensure each judge receives the charge sheet and all four advocate arguments.
6. Prevent judges from accessing other judges' rulings.
7. Validate the structure of every agent response.
8. Present three verdicts separately.
9. Clearly communicate loading, success, empty and failure states.
10. Preserve the results and an understandable record of the execution.
11. Be accessible through a deployed public web application.
12. Be maintained in a public GitHub repository with an auditable development history.

## 3. Scope

### 3.1 Included in the initial version

- The TRB-JS-001 charge sheet.
- Four supplied advocate profiles.
- Three supplied judge profiles.
- The two-stage advocate and judge workflow.
- LLM integration through OpenRouter.
- Structured output validation.
- Execution status and failure handling.
- A results interface showing all arguments and verdicts.
- Recording of cases, runs, results and failures.
- Deployment and documentation.

### 3.2 Not required in the initial version

The following are not required unless later agreed:

- User registration and login.
- Payment systems or subscriptions.
- Public sharing of individual trials.
- A voting system for users.
- Combining the three verdicts into a majority decision.
- Automatic recommendations about which judge is correct.
- A chatbot that replaces the structured Tribunal workflow.
- Novel-based evidence or fan theories.
- Modern criminal law analysis.

The initial product should focus on implementing the specified Tribunal correctly rather than adding unrelated features.

### 3.3 Two versions

The updated asset pack requires two versions of the Tribunal:

> Two versions: Build the Tribunal in 2 versions. In version 1, the same LLM plays all 7 participants: the 4 advocates and the 3 judges. In version 2, each of the 7 participants is played by a different LLM, so you use 7 LLMs. Everything else is the same in both versions: the charge sheet, the profiles, the sequence and the output formats.

Version 1 uses `OPENROUTER_MODEL` for all seven participants. Its default is `z-ai/glm-5.3`. Version 2 uses the seven models below, one per participant.

| Participant | Version 1 model | Version 2 model |
|---|---|---|
| Jon Snow (advocate, Defense) | `OPENROUTER_MODEL` | `z-ai/glm-5.3` |
| Tyrion Lannister (advocate, Defense) | `OPENROUTER_MODEL` | `google/gemini-3.1-flash-lite` |
| Daenerys Targaryen (advocate, Prosecution) | `OPENROUTER_MODEL` | `mistralai/mistral-large-2512` |
| Grey Worm (advocate, Prosecution) | `OPENROUTER_MODEL` | `openai/gpt-oss-120b` |
| Judge A (Duty and Right) | `OPENROUTER_MODEL` | `deepseek/deepseek-v4-pro` |
| Judge B (Harm and Liberty) | `OPENROUTER_MODEL` | `qwen/qwen3.7-plus` |
| Judge C (Power and Responsibility) | `OPENROUTER_MODEL` | `minimax/minimax-m3` |

Startup stops with a clear message if version 2 does not have seven different models. A failed model is never replaced by another one: a retry uses the same stored snapshot and model. The version is stored with the run and cannot change after the run is created.

---

## 4. Users and primary workflow

### 4.1 Main user journey

1. The user opens the Tribunal application.
2. The user sees an introduction to the case and the purpose of the Tribunal.
3. The user reviews or submits the charge sheet in the agreed format.
4. The user starts a Tribunal run.
5. The application executes the four advocates independently.
6. The application displays the advocate execution status and arguments.
7. After four valid advocate results are available, the application executes the three judges independently.
8. The application displays the three judges' verdicts and reasons separately.
9. The user compares the arguments and verdicts.
10. The user makes the final judgment.

### 4.2 Charge sheet submission

The application must provide a way to submit a charge sheet using the agreed structure.

The initial charge sheet must contain:

- Case ID.
- Source.
- Defendant.
- Deceased or affected party.
- Description of the act.
- Exact question to be judged.
- Allowed verdicts.
- Type of judgment.
- Agreed factual record.
- Open questions.
- Evidence rules and exclusions.

The initial application must provide TRB-JS-001 using the supplied asset pack.

The charge sheet must be available to all four advocates and all three judges.

The application must reject an invalid or incomplete submission with a clear explanation rather than silently proceeding with missing information.

### 4.3 Agreed submission format

A charge sheet is submitted as one structured document with these fields. All are required. Every field has a maximum length. Length is counted in Unicode code points in the submitted text without trimming. For list fields, the item count and the maximum length of each item apply.

| Field | Content | Valid when | Maximum length |
|---|---|---|---|
| `caseId` | Case identifier | Non-empty text | 64 characters |
| `title` | Case title | Non-empty text | 200 characters |
| `source` | Where the case comes from | Non-empty text | 300 characters |
| `defendant` | Person whose decision is judged | Non-empty text | 150 characters |
| `affectedParty` | Deceased or affected party | Non-empty text | 150 characters |
| `act` | What happened | Non-empty text | 2,000 characters |
| `question` | Exact question to be judged | Non-empty text | 1,000 characters |
| `allowedVerdicts` | Permitted verdicts | Exactly `JUSTIFIED` and `NOT JUSTIFIED` | Fixed values; no length input |
| `judgmentType` | Type of judgment | Non-empty text | 1,000 characters |
| `agreedFacts` | Agreed factual record | 1–20 non-empty items | 1,000 characters per item |
| `openQuestions` | Questions in dispute | 1–20 non-empty items | 1,000 characters per item |
| `noteToJudges` | What the judges must decide and leave aside | Non-empty text | 2,000 characters |
| `evidenceRules` | Rules for using evidence | 1–15 non-empty items | 1,000 characters per item |
| `exclusions` | What is not allowed as evidence | 1–15 non-empty items | 1,000 characters per item |

The form opens already filled with TRB-JS-001, so a first-time user can start without typing. If a field is invalid, including being over its maximum length or a list having too many items, the application names that field, says what is wrong, keeps everything the user entered, and starts no agent.

---

## 5. Advocate specification

### 5.1 Advocate panel

There must be exactly four advocate roles in the initial Tribunal.

| Advocate | Side | Profile |
|---|---|---|
| Jon Snow | Defense | The reluctant protector |
| Tyrion Lannister | Defense | The strategist who weighs outcomes |
| Daenerys Targaryen | Prosecution | The betrayed queen |
| Grey Worm | Prosecution | The soldier who demands justice |

The application must use the corresponding profiles from the supplied asset pack.

Each profile includes its own task, background, values, key evidence, argument approach, required concessions, blind spots, tone and restrictions.

The agent must follow its assigned profile. It must not invent facts or ignore the evidence restrictions.

### 5.2 Advocate execution rules

Each advocate must run separately.

Every advocate must receive:

- The same charge sheet.
- Their own advocate profile.
- The evidence restrictions.
- The required response format.

One advocate must not receive another advocate's private execution context or draft.

The application must preserve each advocate's result separately.

### 5.3 Required advocate output

Each advocate must return the following structured information:

**1. Position**

One sentence stating whether Jon's killing was justified and why.

**2. Argument**

Exactly three points, each backed by at least one fact from the charge sheet. Permitted television-series evidence may be added to a point but does not replace the charge-sheet fact.

**3. Strongest point against the advocate**

State the strongest argument against their own position fairly, then answer it.

**4. Doubt**

Identify one unclear fact or hypothetical possibility that could change the outcome.

**5. Closing**

A closing argument of no more than 120 words. It should argue the advocate's side while leaving the verdict to the judges.

The application must check that all five required sections are present and non-empty, that there are exactly three points, and that the closing does not exceed 120 words. Words are counted by splitting the text on whitespace. A closing that is too long fails validation; the application must not shorten it.

A response that fails validation must not be treated as a valid advocate result.

### 5.4 Advocate evidence restrictions

Advocates must:

- Use only the agreed facts and the HBO television series.
- Distinguish facts from predictions.
- Clearly label guesses about future events.
- Avoid invented evidence.
- Acknowledge the weaknesses and concessions specified in their profiles.

The novels, interviews, fan theories and modern criminal law are excluded unless the exercise leader explicitly allows them.

---

## 6. Judge specification

### 6.1 Judge panel

There must be exactly three judges.

| Judge | Philosophical basis | Main focus |
|---|---|---|
| Judge A | Immanuel Kant | Duty and right |
| Judge B | John Stuart Mill | Harm and liberty |
| Judge C | Hannah Arendt | Power and responsibility |

The judges apply principles drawn from the supplied book summaries and judge profiles.

They must not claim to be Kant, Mill or Arendt, or claim to know what these thinkers would have decided.

### 6.2 Judge A — Duty and Right

Judge A is based on Kant's principles.

The judge must consider:

- The general rule Jon followed.
- Whether that rule could be followed consistently by everyone.
- Whether Jon respected every person involved.
- Whether one person can kill another using private authority.
- The role of public authority and lawful order.

The judge should give particular weight to the rule behind the action, equal respect for persons and lawful authority.

### 6.3 Judge B — Harm and Liberty

Judge B is based on Mill's principles.

The judge must consider:

- The likelihood and severity of future harm based on what Jon knew.
- The available alternatives to killing.
- The possible consequences of killing and not killing.
- Individual liberty and protection from tyranny.
- The effects on institutions and the general rules that govern society.

The judge must not allow unsupported numerical predictions to decide the case. Uncertainty must be acknowledged.

### 6.4 Judge C — Power and Responsibility

Judge C is based on Arendt's principles.

The judge must consider:

- The relationship between political power and violence.
- Whether people retained the ability to speak, disagree and participate in political life.
- Whether Jon independently exercised judgment.
- Individual responsibility for personal choices.
- The responsibilities of the ruler, adviser, soldier and killer.

The judge must not hide responsibility behind job titles, loyalty or orders.

### 6.5 Judge execution rules

Each judge must execute independently.

Every judge must receive:

- The same charge sheet.
- All four valid advocate arguments.
- Their own judge profile.
- The required judge output format.

The judge must not receive:

- Another judge's verdict.
- Another judge's explanation.
- Another judge's private reasoning or execution context.

The three judge executions must be isolated from each other.

The application must preserve each judge's result independently.

### 6.6 Required judge output

Each judge must return:

**1. Verdict**

Exactly one of the following:

- JUSTIFIED
- NOT JUSTIFIED

The verdict field must contain only the allowed verdict. Any other text, including an empty field or a verdict with a comment added, fails validation. The application must not guess a verdict from the explanation.

**2. Main principle**

Name the principle from the judge's profile that matters most to the decision.

**3. Reasons**

At least two reasons, each supported by relevant facts.

**4. Strongest objection**

State the strongest objection to the judge's conclusion and answer it.

**5. Doubt**

Identify the assumption or uncertainty that would most likely change the verdict if it were wrong.

The application must validate the presence and structure of all required fields.

---

## 7. Tribunal execution protocol

### 7.1 Stage A: Advocate execution

When the user starts a Tribunal run:

1. Validate the charge sheet.
2. Create a new execution record.
3. Prepare the four advocate inputs.
4. Execute each advocate independently.
5. Collect the four responses.
6. Validate each response.
7. Record its status and result.

Each advocate must work from the same charge sheet.

The application may execute the advocates concurrently or sequentially, provided that their inputs and execution contexts remain independent.

### 7.2 Stage B: Judge execution

The judge stage must begin only when all four advocates have returned valid results.

For each judge:

1. Prepare a fresh input.
2. Include the charge sheet.
3. Include all four valid advocate arguments.
4. Include only that judge's own profile and instructions.
5. Execute the judge independently.
6. Validate the returned verdict and explanation.
7. Save the result separately.

No judge may receive another judge's result.

The application must not merge the three judge responses.

### 7.3 Workflow restrictions

The application must not:

- Replace a missing advocate response with an invented argument.
- Run a judge with incomplete advocate arguments.
- Pass one judge's verdict to another judge.
- Automatically select a winning verdict.
- Calculate a majority verdict as the final answer.
- Convert an execution error into a verdict.
- Hide incomplete or failed executions.

### 7.4 Execution status

Each agent execution must have a clear status.

Recommended statuses:

- PENDING
- RUNNING
- COMPLETED
- FAILED

A completed status must only be assigned after successful response validation.

A failed execution must retain its failure information.

### 7.5 Retry behavior

A failed execution may be retried.

A retry must be recorded as a separate attempt, or otherwise preserve the previous failure history.

The application must never silently overwrite a failure record with a successful result.

A retry must not cause a failed output to appear as a completed verdict.

### 7.6 Paths that go wrong

| What happens | What the system does | What the user sees |
|---|---|---|
| The provider returns an error or a rate limit, or does not answer within the time limit | Marks that execution FAILED and stores the reason | The agent's name, "Failed", the reason in plain words, and a Retry action |
| An agent answers in the wrong format | Marks it FAILED, stores the raw answer and the rule it broke | "Failed: the answer did not follow the required format", and a Retry action |
| One or more advocates fail | Keeps the valid arguments; starts no judge | Which advocates failed, and that the judges are waiting for them |
| A failed advocate is retried and succeeds | Starts the judges once all four arguments are valid | The judge stage begins |
| One or two judges fail | Keeps the valid verdicts | The valid verdicts in their places, and a visible failure in each failed judge's place |
| The user reloads or closes the page during a run | The stored run is the source of truth | The true current state of the run when the page is opened again |
| The server stops during a run | On restart, any execution left RUNNING is marked FAILED as interrupted | "Failed: interrupted", and a Retry action |

Retry repeats only the failed execution, with the same inputs. Completed executions are never run again within the same run.

### 7.7 Run concurrency and daily model-call limit

The application must protect the free model quota.

**One active run at a time**

A run is active only while it has a `PENDING` or `RUNNING` attempt, or while the workflow is about to start its judge stage. A run that has stopped with a failed attempt is incomplete but not active. It does not block new runs, its failures stay visible, and it can be retried later. While a run is active, the application must reject a request to start another run with a clear explanation. It must create no run, no agent attempt and no model call. A retry is refused with a clear message while another run is active.

**Daily model-call limit**

The application must enforce a configurable daily limit on model calls, set by `DAILY_MODEL_CALL_LIMIT`. The default is 42 calls per UTC day. The limit counts every call sent to the model provider, including provider errors, timeouts, invalid answers and all retries. Calls refused before a provider request starts do not count. The count must be stored in the database so that a server restart or redeployment does not reset it. It resets at 00:00 UTC.

Before creating a run, the application checks that at least 7 model calls remain available for that UTC day. If fewer remain, it rejects the request with a clear explanation, creates no run or agent attempt, and starts no agent.

Before every model call, including a retry, the application checks the stored count. If the limit has been reached, no provider request starts. If this happens during a run, the affected attempt is recorded as `FAILED` with a clear “daily model call limit reached” reason. A same-day retry request is rejected with a clear explanation and starts no agent. The user sees why no call was made and can retry after 00:00 UTC.

The limit must not be exceeded, even when advocates or judges run in parallel or the server restarts mid-run.

Both versions share the same one-active-run rule and the same daily model-call counter. Starting or retrying a version 1 or version 2 run is checked against both together.

---

## 8. Evidence and reasoning rules

### 8.1 Permitted evidence

For TRB-JS-001, evidence is limited to:

1. The agreed facts in the supplied charge sheet.
2. Events shown in the HBO television series up to and including Season 8, Episode 6.

### 8.2 Excluded evidence

The following must be excluded unless explicitly permitted by the exercise leader:

- Events that appear only in the novels.
- Interviews with actors or writers.
- Fan theories.
- Modern criminal law.

### 8.3 Judging the decision

All participants must judge Jon's decision according to what he could reasonably know at the time.

They must not use hindsight or events that happened afterwards. This includes later events mentioned in an advocate profile as background, such as Grey Worm arresting Jon after the killing.

Facts must be distinguished from guesses about future events.

Suggested alternatives to killing must be treated as hypothetical possibilities. Their feasibility, available time, control over armies and potential consequences must be considered.

The judges must examine whether the killing was justified at that moment, not simply whether Daenerys was a good or evil person.

---

## 9. Interface specification

The interface is the meeting point between the user and the Tribunal.

It must be clear, understandable and usable without external instructions.

### 9.1 Main screens

The initial application should contain these main views:

**Screen 1 — Tribunal introduction**

Display:

- Tribunal name.
- A short explanation of its purpose.
- The four-advocate and three-judge structure.
- The fact that the user retains final judgment.
- A clear action to begin or review the case.

**Screen 2 — Charge sheet**

Display:

- Case ID and case title.
- Defendant and affected party.
- Exact question.
- Agreed facts.
- Open questions.
- Evidence restrictions.
- This notice: “Do not enter personal or confidential information. Runs are public and text is sent to an external model provider.”
- The case submission or confirmation action.

**Screen 3 — Execution progress**

Display:

- The four advocate names and their individual statuses.
- The three judge names and their individual statuses.
- Clear indication of which stage is running.
- Loading indicators for active executions.
- Error messages for failed executions.

The interface must not show an agent as completed before its response has passed validation.

**Screen 4 — Advocate arguments**

Display the four advocate results separately.

Each result must clearly identify:

- Advocate name.
- Side: defense or prosecution.
- Position.
- Three argument points.
- Strongest point against their position and answer.
- Doubt.
- Closing argument.

The interface should make it easy to compare the opposing arguments.

**Screen 5 — Judge verdicts**

Display all three judges side by side when screen space permits, or in clearly separated sections on smaller screens.

Each judge's section must display:

- Judge identity.
- Philosophical basis.
- Verdict.
- Main principle.
- At least two reasons.
- Strongest objection and answer.
- Doubt that could change the verdict.

The three verdicts must never be combined into one conclusion.

**Screen 6 — Final user judgment**

Make it clear that the application has presented three independent judgments and that the final decision belongs to the user.

The application must not automatically tell the user which verdict is correct.

### 9.2 Information hierarchy

The most important information must be visually prominent:

1. The case question.
2. The current execution state.
3. The advocate arguments.
4. The three independent verdicts.
5. The reasoning and uncertainty behind each verdict.
6. Supporting execution information.

The next available action must be obvious to the user.

### 9.3 Interaction model

The initial version should provide only the controls necessary for the workflow:

- Review or edit the charge sheet.
- Start a Tribunal run.
- Review advocate arguments.
- Review judge verdicts.
- Retry an eligible failed execution.
- Start another run if supported by the implementation.

Avoid adding controls that do not serve the main user task.

### 9.4 Feedback and exceptional states

The interface must handle the following:

**Loading:** Explain which agent or stage is currently running.

**Empty:** Explain when results are not yet available.

**Failure:** Clearly identify the failed agent or operation and provide an understandable error message.

**Partial completion:** Show which executions succeeded and which failed.

**Invalid submission:** Explain what needs to be corrected.

**Successful completion:** Clearly indicate that the relevant result has been completed and validated.

A blank result or default verdict must never be used to represent failure.

---

## 10. Application architecture requirements

The application should follow a clear separation of responsibilities.

### 10.1 Frontend

Responsible for:

- Presenting the interface.
- Collecting the charge sheet.
- Showing execution progress.
- Displaying advocate arguments and judge verdicts.
- Communicating errors and other states.

### 10.2 Backend

Responsible for:

- Validating submitted charge sheets.
- Managing the Tribunal workflow.
- Preparing individual agent inputs.
- Calling the LLM provider.
- Validating agent responses.
- Enforcing advocate and judge independence.
- Recording execution status.
- Handling errors and retries.

### 10.3 LLM provider

The course slides identify OpenRouter as the model provider.

The application must call the provider through a server-side integration.

Model choice and configuration should be documented rather than scattered throughout the application.

### 10.4 Database

The database should preserve:

- Submitted charge sheets.
- Tribunal runs.
- Individual agent execution records.
- Advocate outputs.
- Judge outputs.
- Execution statuses.
- Errors and retry history.

The database must not represent an unsuccessful execution as a valid verdict.

### 10.5 Git repository

The public repository must contain the application source code and the documentation needed to understand and audit the project.

It must preserve the development history through meaningful commits.

---

## 11. Audit trail and documentation

The project must preserve a record of:

- What was intended.
- What requirements were specified.
- What context was supplied to the coding agent.
- What plan was approved.
- What code was changed.
- What verification was performed.
- What failures were encountered and how they were handled.

The repository should contain:

- README.md
- SPECIFICATION.md
- AGENTS.md or CONTEXT.md
- Architecture documentation.
- Important technical decisions.
- Test plan and verification results.

Commit messages must describe what changed and why.

A commit must be made before every OpenCode agent run, as required by the project instructions.

The context file must be maintained throughout the project.

The repository should allow someone returning months later to understand what was decided, implemented and checked.

---

## 12. Security and reliability requirements

The following are implementation safeguards recommended for the application:

1. OpenRouter API keys and other secrets must not be exposed in browser code.
2. Secrets must not be committed to the public repository.
3. Environment variables must be documented in an example environment file without real secret values.
4. Provider errors and invalid responses must be handled explicitly.
5. Agent responses must be validated before being presented as completed results.
6. The application must distinguish model-generated content from execution status.
7. User input must be validated before it is passed to the agents.
8. The application must not silently substitute missing information or fabricate a successful result.

---

## 13. Non-functional requirements

### 13.1 Reliability

The workflow must preserve the independence and correctness of agent executions.

A failed execution must not corrupt or misrepresent the results of other agents.

### 13.2 Maintainability

The application should use a clear separation between:

- Advocate profiles.
- Judge profiles.
- Prompt construction.
- LLM integration.
- Workflow orchestration.
- Output validation.
- Data storage.
- User interface.

The architecture must allow changes to an individual profile without unnecessarily changing the whole application.

### 13.3 Usability

The application must be understandable to a first-time user.

Important information should be easy to find, and the next action should be obvious.

### 13.4 Auditability

Important decisions, implementation changes and verification results must be recorded in the repository.

### 13.5 Deployment

The finished application must be deployed and accessible through a public URL.

---

## 14. Acceptance criteria and definition of done

The project is considered complete only when the following criteria can be checked.

| ID | Acceptance criterion | Verification |
|---|---|---|
| AC-01 | User can submit a charge sheet in the agreed format | Submit a valid case |
| AC-02 | Four advocates run separately | Inspect four distinct executions |
| AC-03 | All advocates receive the same charge sheet | Inspect their input records |
| AC-04 | Each advocate follows its own profile | Review generated arguments |
| AC-05 | Advocate output follows the required format | Run output validation |
| AC-06 | Three judges run independently | Inspect three judge executions |
| AC-07 | Each judge receives all four advocate arguments | Inspect judge input records |
| AC-08 | Judges cannot see other judges' rulings | Inspect the inputs and execution isolation |
| AC-09 | Judge output follows the required format | Run output validation |
| AC-10 | Three verdicts are displayed separately | Inspect the results screen |
| AC-11 | Verdicts are never merged | Inspect application output |
| AC-12 | Failed runs appear as failures, never verdicts | Simulate a failed execution |
| AC-13 | Loading, empty and error states are understandable | Test each state |
| AC-14 | Results and execution records are preserved | Inspect stored run data |
| AC-15 | Application is deployed | Open the public URL |
| AC-16 | GitHub repository is public and auditable | Inspect repository and commit history |
| AC-17 | An invalid charge sheet is rejected, the faulty field is named, and no agent starts | Submit a charge sheet with an empty question |
| AC-18 | No judge starts while any advocate result is missing or failed | Force one advocate to fail and inspect the judge records |
| AC-19 | An over-length charge sheet field or list is rejected, the faulty field is named, and no agent starts | Submit a charge sheet with a title over 200 characters and a fact item over 1,000 characters; inspect the response and agent records |
| AC-20 | A run is active only while it has a `PENDING` or `RUNNING` attempt or while the workflow is about to start its judge stage; at most one run is active at a time; a second start is refused clearly and starts no agent; a run stopped with a failed attempt is incomplete, not active, does not block new runs, keeps its failures visible and can be retried later; a retry is refused clearly while another run is active | Start a run and attempt another start while it is active, including just before its judge stage; inspect runs, attempts and model calls. Let a run stop with a failed attempt, confirm a new run can start and the failure remains visible, and confirm a retry is refused while another run is active |
| AC-21 | The configurable daily model-call limit counts every provider call including retries, persists across restarts, and blocks provider calls when reached | With simulated answers and a small limit, consume calls using success, failure and retry cases; inspect the stored counter, clear refusal messages and that no provider call occurs after the limit |
| AC-22 | The charge sheet form displays the public and confidentiality notice | Inspect the charge sheet form |
| AC-23 | Version 1 uses exactly one model for all seven participants | Inspect the seven stored input snapshots of a version 1 run |
| AC-24 | Version 2 uses seven different models, one for each participant | Inspect the seven stored input snapshots of a version 2 run |
| AC-25 | Both versions use the same charge sheet, profiles, sequence, prompts and output formats, and differ only in the model | Compare the stored snapshots of a version 1 and a version 2 run for the same charge sheet |

### Final completion condition

The Tribunal is complete when:

- The user can submit the agreed charge sheet.
- Four advocates and three judges execute according to the protocol.
- All outputs follow their required formats.
- The three verdicts remain separate.
- A failed run is never shown as a verdict.
- The web application is deployed.
- The GitHub repository is public and contains the audit trail.

---

## 15. Open implementation decisions

The specification intentionally left some implementation choices open.

All of them have now been decided and documented; each reason is in [docs/DECISIONS.md](docs/DECISIONS.md) and the linked section of [docs/PLAN.md](docs/PLAN.md).

| Decision | Current position |
|---|---|
| Frontend framework | Decided: React + Vite + TypeScript ([reason](docs/PLAN.md#1-recommended-stack-database-and-host)) |
| Backend implementation | Decided: Node.js + Fastify + TypeScript, enforcing the workflow and agent isolation ([reason](docs/PLAN.md#1-recommended-stack-database-and-host)) |
| Database technology | Decided: Neon Free Postgres in production, PGlite for default tests ([reason](docs/PLAN.md#1-recommended-stack-database-and-host)) |
| Exact LLM model | Decided: the two-version model table in 3.3 ([reason](docs/PLAN.md#two-version-update-23-december-2026)) |
| Parallel or sequential advocate calls | Decided: parallel advocates, with independence preserved by frozen inputs ([reason](docs/PLAN.md#approved-changes-to-the-first-plan)) |
| Parallel or sequential judge calls | Decided: parallel judges, with independence preserved by frozen inputs ([reason](docs/PLAN.md#approved-changes-to-the-first-plan)) |
| Output validation method | Decided: OpenRouter JSON Schema plus strict server-side validation ([reason](docs/PLAN.md#1-recommended-stack-database-and-host)) |
| Hosting provider | Decided: Render Free Web Service ([reason](docs/PLAN.md#1-recommended-stack-database-and-host)) |

Constraints these choices must respect:

- A run makes 7 model calls. On 20 December 2026 OpenRouter's documentation gave accounts with less than 10 credits purchased a limit of 20 requests a minute and 50 a day on free models, which is at most 7 full runs a day. Automated tests must therefore use recorded or simulated answers, not live calls.
- A run can outlast the request time limit of some hosting plans. The chosen host must support the run, or the workflow must be split into shorter calls.
- The database must survive a restart or a new deployment, so a file on temporary disk is not enough.
- The workflow must allow at most one active run (as defined in 7.7; a run stopped with a failed attempt is incomplete but not active) and enforce a configurable daily model-call limit (default 42, counting retries) stored in the database. Charge-sheet fields and lists must respect the maximum lengths in section 4.3.

The implementation must not change the course's required Tribunal behavior merely to simplify the code.

---

## 16. Source of truth

The following materials govern this specification:

1. **Agentic Software Engineering — Session 4:** The Tribunal, agentic workflow, design and documentation, Mikael Gorsky, 17 December 2026.
2. **The Tribunal: Jon Snow Case Asset Pack:** Case TRB-JS-001, Version 1.0.

The case asset pack is the authoritative source for the exact charge sheet, agreed facts, evidence restrictions, advocate profiles and judge profiles.

If an implementation decision appears to conflict with the supplied materials, the course requirements take priority. Any proposed change to those requirements must be explicitly reviewed rather than silently introduced.

---

## 17. Milestones and change record

| Date | Milestone |
|---|---|
| 22 December 2026, 12:00 | Checkpoint: specification, context file, repository with the first commits |
| 24 December 2026, 23:59 | Final: public repository with audit trail, deployed application |

| Version | Change | Reason |
|---|---|---|
| 1.0 | Initial specification | |
| 1.1 | The case question uses the exact wording of the asset pack (1.3) | The earlier wording differed from the authoritative source |
| 1.1 | Added the submission format (4.3) and AC-17 | "The agreed format" was required but not defined |
| 1.1 | Every argument point needs a charge-sheet fact (5.3) | Required by the asset pack |
| 1.1 | Defined word counting and strict verdict checking (5.3, 6.6) | Two people must reach the same result when checking |
| 1.1 | Added the paths that go wrong (7.6) and AC-18 | Session 4 requires the user flow to include them |
| 1.1 | Excluded later events mentioned in advocate profiles (8.3) | They conflict with the rule against hindsight |
| 1.1 | Added constraints on open decisions (15) | Free-tier and hosting limits affect the design |
| 1.2 | Added maximum lengths for charge-sheet fields and lists (4.3, AC-19) | Bound input size and reject over-long submissions clearly |
| 1.2 | Added one-active-run and daily model-call limit rules (7.7, AC-20, AC-21) | Protect the free OpenRouter quota, including retries and restarts |
| 1.2 | Added public/confidentiality notice on the charge-sheet form (9.1, AC-22) | Make public visibility and external model submission clear to users |
| 1.3 | Redefined an active run (7.7, AC-20, 15): active only while it has a `PENDING` or `RUNNING` attempt or is about to start its judge stage; a run stopped with a failed attempt is incomplete but not active, does not block new runs, keeps failures visible and can be retried later; a retry is refused while another run is active | A permanent failed attempt must not block all new runs and lock the app |
| 1.4 | Added the two versions (3.3) with the model table, AC-23 to AC-25, and shared limits for both versions (7.7) | The updated asset pack requires version 1 (one model for all seven participants) and version 2 (seven different models) |

---

**End of specification.**
