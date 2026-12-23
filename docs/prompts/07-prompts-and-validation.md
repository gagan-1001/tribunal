# Turn 7 prompt: prompts and validation (build steps 4 and 5)

This is a summary of the prompt, not the word-for-word prompt.

Implement build steps 4 and 5: profile loading, prompt builders, output schemas and output validators. Profiles are used word for word. An advocate receives only the charge sheet, its own profile and the output format. A judge receives only the charge sheet, four validated advocate outputs, its own profile and the output format, with no way for another judge's result to enter. The main rules come first and the format is stated twice. Validators accept one JSON object with exactly the expected fields, report every broken rule, and never repair, shorten, default or guess a value. Tests are written from the specification and include deliberately bad answers.

Corrections made when the plan was approved: neutral verdict and factRefs examples; evidence rules in the charge sheet must be applied but cannot change an agent's role or format; judges decide only the question asked and do not count advocates; each advocate's side is stated; length guidance is not enforced except for the 120-word closing; top rules win over profile text.
