# BC Birth Sum 2008: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-15 | calculation | birDurRupHour = whole hours + ':' + minutes with two digits. Only when the user runs the calculation. | Not changed. “5:3” stays as it was saved. | `births.test.js` |
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-49 | print | Print labIndication2 from 455,160 on (behind “Primary Indication:”). labOther2 stays at 355,160 and must end before 382; longer text goes to the continuation page. | Not changed. New prints of old records become readable. | `births-paper.test.js` |
| COR-59 | caption | Caption of delEstBld2: “500-1000 cc”. The first (“<500 cc”) and the third (“>1000 cc”) stay. | Not changed. The mark was always printed in the paper's box “500 - 1000”. | `births.test.js`, `corrections.test.js` |
| COR-60 | caption | Caption of delCordClampedLate: “Late (≥2min)”. | Not changed. | `births.test.js`, `corrections.test.js` |
| COR-72 | caption | Caption of delOther in the row “Fetal position at delivery”: “Other”. The caption of labOtherPresentation stays. | Not changed. The tick was always printed at “Other” in this row. | `births.test.js` |
| COR-81 | caption | Visible words only, everywhere on the form: Cord Gases, Abnormalities, “Trial of Labour” | Not changed. | `births.test.js`, `corrections.test.js` |
| COR-88 | behaviour | Elapsed times: with a missing or impossible date or time, or an end before the start, nothing is written and a message names the fields | Not changed. | `births.test.js` |
| COR-95 | behaviour | A date question refuses a text that is no real date in the order of the form, with a message, and keeps the typed text in the box. A text question keeps what was typed. Leaving a box never changes a typed text into another day or empties it. | Not changed. A changed date cannot be recognised afterwards. | `every-form.test.js` |
| COR-119 | print | Print labNumInserted on the line “Inserted” of the second row of the induction. | Not changed. A new print of an old record shows the number. | `births-paper.test.js` |
| COR-125 | storage | A tick that is taken away is stored as not ticked. The print shows the ticks on the page, or the record that was saved just before the print. | Not changed. A tick in an old record may be one that somebody wanted to remove, and Yes and No can both be ticked. | `births-paper.test.js`, `every-form.test.js` |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Nothing.
