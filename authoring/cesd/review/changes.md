# CESD: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-70 | caption | Scoring note: “reserved” becomes “reversed”, “sympotomatology” becomes “symptomatology”. | Not changed. Only words on the screen change. | `cesd.test.js`, `corrections.test.js` |
| COR-77 | caption | Visible words only, everywhere on the form: “how often you have felt this way”, Occasionally | Not changed. | `cesd.test.js`, `corrections.test.js` |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Shown below the form when something is recorded there.

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Details of the record | Study ID | `studyID` | |
