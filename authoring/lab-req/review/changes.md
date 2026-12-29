# Lab Req: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-45 | print | PDF: print h_other as “Hematology – <text>” and i_other as “Immunology – <text>” in the area for other tests, when h_otherC or i_otherC is ticked. If the box is ticked without a name, or a name is written without a tick, the form asks before it prints; “Print anyway” makes the paper as the original made it, without that test, and a record that can only be read prints without the question. | Not changed. A new print of an old order shows the tests that were missing. | `lab-req.test.js`, `requisition.cjs` |
| COR-61 | caption | Caption of the row: “W.B.C. count” on the screen and in the HTML print. The insurer “WCB” stays. | Not changed. The name under which the tick is stored stays. | `corrections.test.js` |
| COR-89 | behaviour | A one-line box takes only as many characters as its column holds, or the page says that the text does not fit; nothing is cut without a word | Not changed. | `every-form.test.js` |
| COR-118 | print | PDF: the cross and the typed words of v_hepA and v_hepB beside it. | Not changed. A new print of an old order shows the words. | not named in a test of this form |
| COR-125 | storage | A tick that is taken away is stored as not ticked. The print shows the ticks on the page, or the record that was saved just before the print. | Not changed. A tick in an old record may be one that somebody wanted to remove, and Yes and No can both be ticked. | `every-form.test.js` |
| COR-147 | prefill | A birth date of the chart that is no whole date is not used for a date or an age. The page names the parts that the chart has. The growth charts and bc-ar-2020 show the parts. | Not changed. A saved form can hold a birth date or an age that came from such a change. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Clinical answers | Signature | `signature` |  |
