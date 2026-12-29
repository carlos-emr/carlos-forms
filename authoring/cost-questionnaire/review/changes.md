# Cost Questionnaire: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-104 | validation | The box says at once that it takes whole numbers only. Nothing is rounded without a word. | Not changed. | not named in a test of this form |
| COR-107 | behaviour | The message comes only when an answer is really missing. | Not affected. The answers were saved correctly. | not named in a test of this form |
| COR-109 | behaviour | The box stays empty. | Not changed. A cost of 0 in an old record can mean “deleted”. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Shown below the form when something is recorded there.

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Details of the record | Study ID | `studyID` | |
