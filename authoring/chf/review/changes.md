# CHF: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-07 | calculation | Use the factor 0.742 only when the sex in the patient's chart is F, and 1 when it is M. Give no estimate for any other or missing sex. Never write to `sex`. For a saved record take the sex from the chart (demographic.sex), not from the saved column formCHF.sex: the original stored F there for every patient whose eGFR it calculated. Recalculate only when the creatinine of that visit is edited. Equation, factor 186, cap 90 and ages 18 to 85 stay (Q-02). | Not changed. Saved eGFR values of men are too low, by up to a quarter (52 instead of 70), never too high. The values of women are not affected. The sex saved with such a record may be F. | `chf.test.js` |
| COR-09 | calculation | When the creatinine of a visit is blank or not a positive number of two or three digits, leave its eGFR blank. Do this only when the creatinine is edited; never on opening. | Not changed. A saved 90 beside an empty creatinine may come from this mistake. | `chf.test.js` |
| COR-30 | storage | Bind the second and third box to the columns ervisits2 and ervisits3. Show an old blank as blank, never as 0. | Not changed. The missing numbers cannot be recovered. A blank in an old record does not mean zero. | `chf.test.js` |
| COR-31 | storage | Bind the three text boxes to the existing columns challange1, challange2 and challange3 (60 characters each). Do not rename the columns. | Not changed. The missing text cannot be recovered. | `chf.test.js` |
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-55 | caption | Unit beside creat1, creat2 and creat3: “µmol/L”. Sodium and potassium keep mmol/L. No number changes. | Not changed. The unit was never stored. A creatinine typed in mmol/L (for example 0.09) cannot have made an eGFR too high: the page calculates only from two or three digits. It showed a message for 0.09 and calculated nothing, but the number itself could be saved. It is not converted. | `chf.test.js` |
| COR-95 | behaviour | A date question refuses a text that is no real date in the order of the form, with a message, and keeps the typed text in the box. A text question keeps what was typed. Leaving a box never changes a typed text into another day or empties it. | Not changed. A changed date cannot be recognised afterwards. | `every-form.test.js` |
| COR-147 | prefill | A birth date of the chart that is no whole date is not used for a date or an age. The page names the parts that the chart has. The growth charts and bc-ar-2020 show the parts. | Not changed. A saved form can hold a birth date or an age that came from such a change. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Nothing.
