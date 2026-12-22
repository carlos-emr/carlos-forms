# Annual V2: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-63 | caption | In the list “Major RF's” on both pages: “Primary hyperparathyroidism”. “Clinical hyperthyroidism” in the minor list stays. | Not changed. Only words on the screen change. | `annual-v2.test.js`, `corrections.test.js` |
| COR-71 | caption | On both pages “age > 65 yes” becomes “age > 65 yrs” and “Age > 50 yes” becomes “Age > 50 yrs”. No number changes; whether the numbers are still current is in Q-35. | Not changed. Only words on the screen change. | `annual-v2.test.js`, `corrections.test.js` |
| COR-79 | caption | Visible words only, everywhere on the form: caffeine, annually | Not changed. | `annual-v2.test.js`, `corrections.test.js` |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Nothing.
