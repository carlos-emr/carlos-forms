# MMSE: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-69 | caption | Repetition: “NO IFS, ANDS OR BUTS”. Copying: “Ignore any tremor or rotation.” | Not changed. No point and no total changes. | `corrections.test.js`, `mmse.test.js` |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Nothing.
