# Health Passport: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-17 | prefill | When a NEW passport is filled, skip prevention entries whose status is refused (1) or ineligible (2). Enter given (0) and given elsewhere (3). Never fill or change a saved passport. | Not changed. An older passport may show a refused vaccine as given. | `health-passport.test.js` |
| COR-27 | prefill | New passport: influenza from Inf or Flu, hepatitis A from HA or HepA, hepatitis B from HB or HepB. Do not split the combined vaccine HAHB between the rows; leave it with the other vaccines. The pneumococcal row is an open question, see Q-06. | Not changed. | `health-passport.test.js` |
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-95 | behaviour | A date question refuses a text that is no real date in the order of the form, with a message, and keeps the typed text in the box. A text question keeps what was typed. Leaving a box never changes a typed text into another day or empties it. | Not changed. A changed date cannot be recognised afterwards. | `every-form.test.js` |
| COR-137 | prefill | “PRN” stands with the medicine on both pages, with or without a frequency. A medicine without a dose or a name is named in a message. Only vaccines take the places for other vaccines. An entry of unknown kind or state is named on the page and not filled in. | Not changed. Only a new passport is filled. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Nothing.
