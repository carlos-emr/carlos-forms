# Letterhead: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-35 | prefill | Join only the parts that are not blank: health number and version; street, city, province and postal code. No stray commas or spaces for a missing part. | Not affected. Only new forms are filled. | `letterhead.test.js` |
| COR-36 | prefill | New letter: fill t_address1 with the address of the chosen specialist. Never fill a saved letter. | Not affected. Only new letters are filled. | `letterhead.test.js` |
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-89 | behaviour | A one-line box takes only as many characters as its column holds, or the page says that the text does not fit; nothing is cut without a word | Not changed. | `every-form.test.js` |
| COR-95 | behaviour | A date question refuses a text that is no real date in the order of the form, with a message, and keeps the typed text in the box. A text question keeps what was typed. Leaving a box never changes a typed text into another day or empties it. | Not changed. A changed date cannot be recognised afterwards. | `every-form.test.js` |
| COR-147 | prefill | A birth date of the chart that is no whole date is not used for a date or an age. The page names the parts that the chart has. The growth charts and bc-ar-2020 show the parts. | Not changed. A saved form can hold a birth date or an age that came from such a change. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Shown below the form when something is recorded there.

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Details of the record | Referral number of the specialist | `billingreferral_no` | |
| Clinical answers | To, second line | `t_name2` |  |
| Clinical answers | To: address, second line | `t_address2` |  |
