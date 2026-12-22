# Mental Health Form14: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-28 | validation | Check the form's own date fields when they are edited: Form 1 onDate, todayDate; Form 14 signatureDate; Form 42 dateOfExamination, dateOfSign, dateOfOrder, dateOfSign2; chart checklist: every date. An impossible date is refused with its name. Blank is allowed. Free-text date and time boxes (datetimeOfDetention, datetimeOfDelivered) are not checked. Which order of day, month and year to accept is question Q-07. | Not changed. An unusual date that is already saved still opens. | `every-form.test.js`, `mental-act.cjs` |
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-68 | caption | Screen heading as above. No field and no print changes. | Not changed. The printed form always had the right title. | `corrections.test.js` |
| COR-89 | behaviour | A one-line box takes only as many characters as its column holds, or the page says that the text does not fit; nothing is cut without a word | Not changed. | `every-form.test.js` |
| COR-147 | prefill | A birth date of the chart that is no whole date is not used for a date or an age. The page names the parts that the chart has. The growth charts and bc-ar-2020 show the parts. | Not changed. A saved form can hold a birth date or an age that came from such a change. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Nothing.
