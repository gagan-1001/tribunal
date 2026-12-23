# Protocol and required output formats

**Purpose:** The Tribunal produces separate judgments, and each judge explains their reasons. The verdicts stay apart. They are never merged into one answer.

**Sequence:** Run each of the four advocates separately. Give each of them the same charge sheet. Then give each judge the charge sheet, all four arguments, and the verdict format. Run each judge separately. Never show one judge another judge’s ruling.

Two versions: Build the Tribunal in 2 versions. In version 1, the same LLM plays all 7 participants: the 4 advocates and the 3 judges. In version 2, each of the 7 participants is played by a different LLM, so you use 7 LLMs. Everything else is the same in both versions: the charge sheet, the profiles, the sequence and the output formats.

**What counts as evidence:** Use only two sources of facts: the agreed facts in the charge sheet, and what happens in the HBO TV series. A guess about the future, or about what Jon could have done instead, must be clearly labeled as a guess.

**About the judges:** Each judge profile turns ideas from specific books into working rules. The judges do not pretend to be Kant, Mill, or Arendt. They make no claim to know what these thinkers would have decided.

## Required advocate output

- Position: one sentence that says whether the killing was justified, and why.
- Argument: three points, each backed by facts from the charge sheet.
- Strongest point against you: state it fairly, then answer it.
- Doubt: name one unclear fact, or one “what if”, that could change the outcome.
- Closing: 120 words or fewer. Argue your side and leave the verdict to the judges.

## Required judge output

- Verdict: JUSTIFIED or NOT JUSTIFIED, and nothing else.
- Main principle: name the principle from your profile that matters most to your decision.
- Reasons: at least two, each based on facts.
- Strongest objection: state it, then answer it.
- Doubt: name the assumption that would most likely flip your verdict if it were wrong.
