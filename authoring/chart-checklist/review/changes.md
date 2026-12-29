# Chart Checklist: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-28 | validation | Check the form's own date fields when they are edited: Form 1 onDate, todayDate; Form 14 signatureDate; Form 42 dateOfExamination, dateOfSign, dateOfOrder, dateOfSign2; chart checklist: every date. An impossible date is refused with its name. Blank is allowed. Free-text date and time boxes (datetimeOfDetention, datetimeOfDelivered) are not checked. Which order of day, month and year to accept is question Q-07. | Not changed. An unusual date that is already saved still opens. | `every-form.test.js` |
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-95 | behaviour | A date question refuses a text that is no real date in the order of the form, with a message, and keeps the typed text in the box. A text question keeps what was typed. Leaving a box never changes a typed text into another day or empties it. | Not changed. A changed date cannot be recognised afterwards. | `every-form.test.js` |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Details of the record | Name of the patient | `patientName` |  |
| Details of the record | Address | `c_address` |  |
