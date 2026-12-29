# PeriMenopausal: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-57 | caption | Row caption of vitaminD1 to vitaminD4: “Vitamin D - 400 IU/day”. The calcium text “less than 400 mg/day” is right and stays. Whether 400 is still the advised amount is a question (Q-33). | Not changed. The dates and notes in the row stay. | `corrections.test.js` |
| COR-64 | caption | Second definition line: “Osteoporotic > 2.5 Sds}”. “BMD (bone mass density)” becomes “BMD (bone mineral density)”. | Not changed. Only words on the screen change. | `corrections.test.js` |
| COR-80 | caption | Visible words only, everywhere on the form: CMAJ 1996 | Not changed. | `corrections.test.js` |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Details of the record | Page of the last visit | `lastVisited` |  |
