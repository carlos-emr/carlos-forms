# Late Life FDI: Function component: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-107 | behaviour | The message comes only when an answer is really missing. | Not affected. The answers were saved correctly. | not named in a test of this form |
| COR-108 | calculation | No total while nothing is answered, or while a question has two answers. | Not affected. The total is never saved. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Shown below the form when something is recorded there.

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Details of the record | Study ID | `studyID` | |
