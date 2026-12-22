# The Home Falls and Accidents Screening Tool (HOME FAST): what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-65 | caption | Item 3, new visits: “Score 'no' if lino or tiles are in the kitchen, bathroom or laundry, in addition to any polished floors or tiled/lino surfaces elsewhere. Can only score 'yes' if, in addition to other rooms, the kitchen, bathroom and laundry have non slip or slip resistant floor surfaces.” Item 1: “No cords or clutter …”. Saved visits keep the old text of item 3 through the edition handling that the form has (D11). If that is not possible, leave item 3 as it is and report it. | Not changed. A saved visit keeps the instruction it was scored with, and no score is calculated again. | `home-fast.test.js` |
| COR-84 | caption | Visible words only, everywhere on the form: robust, easily | Not changed. | `corrections.test.js` |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Shown below the form when something is recorded there.

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Details of the record | Study ID | `studyID` | |
