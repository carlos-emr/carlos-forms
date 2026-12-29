# ImmunAllergies: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-121 | behaviour | “Print” prints and does nothing else: nothing is sent or saved, the page stays open with what was typed. | Not changed. A chart may hold one extra record for each print. | `immunallergies.test.js` |
| COR-122 | caption | “Exip. date” → “Exp. date” in new visits, as COR-110. The other languages stay. | Not changed. | `corrections.test.js`, `immunallergies.test.js` |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Nothing.
