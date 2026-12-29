# BC-INR: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-06 | prefill | Offer a laboratory INR only when its date is after the latest date that is already recorded in date1..date20 of the sheet. Drop every result dated on or before that date, not every second one. The other changes to the import are COR-105 and COR-106. | Not changed. An older sheet may hold a row with an old date below a newer one. | `bc-inr.test.js` |
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-56 | caption | Tablet key: “7-yellow” becomes “7.5-yellow”. Nothing else in the key changes. | Not changed. The key is printed text. A new print of an old record shows the corrected key. | `bc-inr.test.js`, `corrections.test.js` |
| COR-91 | behaviour | A date box whose column holds a date accepts only a valid date in its own order, and says so; never a silent other date | Not changed. | not named in a test of this form |
| COR-95 | behaviour | A date question refuses a text that is no real date in the order of the form, with a message, and keeps the typed text in the box. A text question keeps what was typed. Leaving a box never changes a typed text into another day or empties it. | Not changed. A changed date cannot be recognised afterwards. | `every-form.test.js` |
| COR-105 | prefill | Only a row with neither a date nor an INR is used. | Not changed. When an INR was replaced, an earlier saved version of the sheet can still hold it. | not named in a test of this form |
| COR-106 | prefill | All groups of a report are read. The results stand in the order of their dates. Notes on the page name every INR that is not on the sheet, and why: with date and value, or with the number of the report when something about it is unclear. An INR that is not newer than the latest date of the sheet is named, not placed. A date of the sheet after today gets a warning. A result is not placed when its report is also in the chart of another patient or names more than one patient. A report that was filed twice for the patient counts once. The name of the test is the second part of the identifier, or its only part, without regard to capitals. A user without the right to read laboratory results (_lab) gets none. | Not changed. The laboratory reports themselves are complete. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Details of the record | Address | `c_address` |  |
| Details of the record | City | `c_city` |  |
| Details of the record | Province | `c_province` |  |
| Details of the record | Postal code | `c_postal` |  |
| Details of the record | Date of birth | `c_dateOfBirth` |  |
| Details of the record | Health number | `c_hin` |  |
