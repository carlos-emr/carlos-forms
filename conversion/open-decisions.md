# Open decisions of the converted forms

The conversion keeps what the original form does. Where the original has a clear mistake, the review ledger of CARLOS has a numbered correction
(`docs/native-forms/corrections-for-review.md`, COR-nn). Its open questions for a clinician or the owner have the numbers Q-nn. This page does not repeat them.

`review/changes.md` of each form says which corrections it has, with their tests, and which answers are kept without a place on a page.

These points are in no ledger, because they are about the packages themselves:

| Form | Point | What holds until it is decided |
|---|---|---|
| `rh-immune-globulin` | The original has a window with 21 questions that records one injection as a prevention. The specification has no question that is only the input of a command | The form shows and withdraws injections. It cannot add one, so it is not published yet |
| `counseling`, `internet-access`, `invoice`, `rh-immune-globulin`, `satisfaction-scale`, `self-assessment` | They are in no list of forms of a CARLOS database, so the chart does not show their saved records | The same: `"listed": "direct"` in `inventory.json`. With `"listed"` the chart would show them |
| `bpmh` | The original keeps its two lists as JSON text in one column each. The engine reads such a column and never writes it | New revisions are kept by CARLOS itself (`"write": "frozen"`). A report that reads the original table does not see them |
