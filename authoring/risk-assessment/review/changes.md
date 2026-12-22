# Self Administered Questions Used in Self-Report Risk Index: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-110 | caption | “a friend, relative or neighbour”, necessary | Not changed. | `corrections.test.js` |
| COR-147 | prefill | A birth date of the chart that is no whole date is not used for a date or an age. The page names the parts that the chart has. The growth charts and bc-ar-2020 show the parts. | Not changed. A saved form can hold a birth date or an age that came from such a change. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Shown below the form when something is recorded there.

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Details of the record | Study ID | `studyID` | |
