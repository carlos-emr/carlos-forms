# BC-AR: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-12 | validation | On pages 2 and 3 refuse to save when any date field holds an impossible date, and name the field. Page 1 already did this. Blank dates are allowed. An unusual value that is already stored must still open and must not block saving unless that field is edited. | Not changed. A date that was moved cannot be recognised afterwards. | `antenatal-suite.cjs` |
| COR-24 | storage | Bind to the real column names: pg1_disVBAC (2003); ar2_topVBAC (2007 and 2012, pages 2 and 3); pg2_FM1 to pg2_FM16 (2007, page 2); Section8DATE and Section8SIGNATURE (newborn 2008, page 1). Do not rename columns. | Not changed. What was lost cannot be recovered from the newest version; an earlier saved version may still have it. | not named in a test of this form |
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-52 | print | Draw every pair of values. Do not use the horizontal position as a key. | Not changed. A new print of an old record may show a point that was missing. | not named in a test of this form |
| COR-74 | caption | Language picker for pg1_langPref: “Hindu” becomes “Hindi”, as text and as inserted value. | Not changed. A saved “Hindu” stays as it is, on the screen and on the print. | `antenatal-suite.cjs` |
| COR-95 | behaviour | A date question refuses a text that is no real date in the order of the form, with a message, and keeps the typed text in the box. A text question keeps what was typed. Leaving a box never changes a typed text into another day or empties it. | Not changed. A changed date cannot be recognised afterwards. | `every-form.test.js` |
| COR-102 | calculation | The age of a visit is counted from the due date that stands on the page. When the box holds no valid date, a message says so and no age is written. The BMI of a visit (2012) uses the height that stands on the page. The age of the patient at the due date (2007, 2012) uses the due date that stands on the page. | Not changed. An old record can hold an age that does not fit its due date, or a BMI that does not fit its height. | not named in a test of this form |
| COR-103 | calculation | An empty box stays empty. Text that is not a number stays as it is, and a message says so. | Not changed. A weight of 0 or “NaN” in an old record can come from this. | not named in a test of this form |
| COR-117 | print | A fundal height that the chart cannot show (weeks 16 to 40, 11 to 40 cm) puts the sign † at the chart and is listed on the last page with its week. | Not changed. A new print of an old record may have the sign and one page more. | not named in a test of this form |
| COR-125 | storage | A tick that is taken away is stored as not ticked. The print shows the ticks on the page, or the record that was saved just before the print. | Not changed. A tick in an old record may be one that somebody wanted to remove, and Yes and No can both be ticked. | `antenatal-suite.cjs`, `every-form.test.js` |
| COR-147 | prefill | A birth date of the chart that is no whole date is not used for a date or an age. The page names the parts that the chart has. The growth charts and bc-ar-2020 show the parts. | Not changed. A saved form can hold a birth date or an age that came from such a change. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Nothing.
