# BC-NewBorn: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-37 | prefill | Bind the boxes to pg2_formDate and pg3_formDate. A blank stays blank. | Not changed. Dates that were replaced cannot be recovered. | `births.test.js` |
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-95 | behaviour | A date question refuses a text that is no real date in the order of the form, with a message, and keeps the typed text in the box. A text question keeps what was typed. Leaving a box never changes a typed text into another day or empties it. | Not changed. A changed date cannot be recognised afterwards. | `every-form.test.js` |
| COR-114 | print | Sheet 3 prints pg3_formDate, pg3_11Date1 to pg3_11List13 and pg3_Signature, not the boxes of page 2. | Not changed. A new print of an old record shows notes of page 3 that were never on paper. | `births-paper.test.js` |
| COR-115 | print | Sheets 2 and 3, section 9: the box and the word DEFERRED are always on the paper; the box has a cross when ar2_9Test1a is ticked. | Not changed. | `births-paper.test.js` |
| COR-123 | storage | An empty time stays empty: nothing in the box, no time in the record and none on paper. An old 00:00:00 is shown as it is. | Not changed. An old 00:00:00 cannot be told from a real midnight. | `births-paper.test.js` |
| COR-125 | storage | A tick that is taken away is stored as not ticked. The print shows the ticks on the page, or the record that was saved just before the print. | Not changed. A tick in an old record may be one that somebody wanted to remove, and Yes and No can both be ticked. | `births-paper.test.js`, `every-form.test.js` |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Nothing.
