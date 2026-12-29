# Mental Health Form1: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-28 | validation | Check the form's own date fields when they are edited: Form 1 onDate, todayDate; Form 14 signatureDate; Form 42 dateOfExamination, dateOfSign, dateOfOrder, dateOfSign2; chart checklist: every date. An impossible date is refused with its name. Blank is allowed. Free-text date and time boxes (datetimeOfDetention, datetimeOfDelivered) are not checked. Which order of day, month and year to accept is question Q-07. | Not changed. An unusual date that is already saved still opens. | `every-form.test.js`, `mental-act.cjs` |
| COR-35 | prefill | Join only the parts that are not blank: health number and version; street, city, province and postal code. No stray commas or spaces for a missing part. | Not affected. Only new forms are filled. | `mental-health-form1.test.js` |
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-75 | caption | Visible words only, everywhere on the form: reasonable, opinion, observations, psychiatric, previously, “you are likely”, “without delay”, “The Future Test” | Not changed. | `corrections.test.js` |
| COR-89 | behaviour | A one-line box takes only as many characters as its column holds, or the page says that the text does not fit; nothing is cut without a word | Not changed. | `every-form.test.js` |
| COR-125 | storage | A tick that is taken away is stored as not ticked. The print shows the ticks on the page, or the record that was saved just before the print. | Not changed. A tick in an old record may be one that somebody wanted to remove, and Yes and No can both be ticked. | `every-form.test.js` |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Nothing.
