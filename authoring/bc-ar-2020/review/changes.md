# BC-AR 2020: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-13 | calculation | d_EDDByLMP = d_LMP + 280 calendar days, calculated from the date alone. Do not recalculate stored dates. | Not changed. In older records the date may be one day early. | `bc-ar-2020.test.js` |
| COR-14 | calculation | gestational age = 280 − (due date − date) days. If 0 or more: floor(n/7) + 'w/' + n%7 + 'd'. If negative: write nothing, keep what was there and show a message. | Not changed. Text that was saved stays. | `bc-ar-2020.test.js` |
| COR-19 | validation | Remove the rule that allows only one of c_medicalHistoryCVHypert, c_medicalHistoryCVPrevHypert and c_medicalHistoryCVOther. Keep the pair c_medicalHistoryCVNo / c_medicalHistoryCVYes and the rule that “No” clears and closes the details. | Not changed. Older records may lack a condition that was removed this way. | `bc-ar-2020.test.js`, `every-form.test.js` |
| COR-21 | prefill | Bind the Tdap date box to d_medicalHistoryImmunizationsTDAPDate for reading and saving. | Not changed. Records saved in OSCAR 19 where both dates are equal should be compared with the vaccine record. | `bc-ar-2020.test.js` |
| COR-23 | prefill | On opening, tick biologicalFatherSameCheck only when t_partnerName and t_biologicalFatherName are both non-blank and equal. When both are blank leave it unticked and the father's name open. Ticking it by hand copies the name and locks the box as before. | Not changed. A record with equal names still opens with the box ticked. | `bc-ar-2020.test.js` |
| COR-25 | prefill | No default value for t_initialExamBP, t_initialExamHR, t_initialExamHT and t_initialExamWT. | Not changed. A saved 0 is still shown as 0. | `bc-ar-2020.test.js` |
| COR-44 | storage | The unique key of the answer tables covers the whole question name (form_id, page_no, field), not its first 20 characters. Store all answers of a page in one transaction. Imported records: keep every answer that exists; do not fill in missing ones. | Not changed. A record from OSCAR 19 can have pages with missing answers. They cannot be recovered, and an empty answer in such a record does not mean “no”. | `bc-ar-2020.test.js` |
| COR-58 | caption | Captions: c_investigationsRubellaImm “Imm”, c_investigationsRubellaNonImm “Non-imm”, c_investigationsHIVNeg “Neg”, c_investigationsHIVPos “Pos”, in this order. | Not changed. A tick keeps the meaning it always had in the database and on the print. | `bc-ar-2020.test.js` |
| COR-85 | print | Print of page 1: append “ per week” to t_substance3MoTobaccoNumCig and t_substancePregTobaccoNumCig, and “ per day” to t_substance3MoCannabisNumUsed and t_substancePregCannabisNumUsed, when the value is only a number (digits, decimals, a range such as 5-10). Print any other text as typed. If the text does not fit in its place, print it on the continuation page with its caption, never cut. The stored value and the screen caption stay. Whether new records should ask per day is question Q-25. | Not changed. **Printed copies already sent overstate the smoking sevenfold** and may need to be corrected with whoever received them. A new print of an old record shows the unit. | `bc-ar-2020.test.js` |
| COR-95 | behaviour | A date question refuses a text that is no real date in the order of the form, with a message, and keeps the typed text in the box. A text question keeps what was typed. Leaving a box never changes a typed text into another day or empties it. | Not changed. A changed date cannot be recognised afterwards. | `every-form.test.js` |
| COR-133 | behaviour | The three boxes have the size 10 instead of 8, so that the whole date can be read. maxlength, stored text and calendar stay. | Not changed. The whole date was always stored. | `every-form.test.js` |
| COR-147 | prefill | A birth date of the chart that is no whole date is not used for a date or an age. The page names the parts that the chart has. The growth charts and bc-ar-2020 show the parts. | Not changed. A saved form can hold a birth date or an age that came from such a change. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Shown below the form when something is recorded there.

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Details of the record | Practitioner who saved page 1 | `1, provider_no` | |
| Details of the record | Practitioner who saved page 2 | `2, provider_no` | |
| Details of the record | Practitioner who saved page 3 | `3, provider_no` | |
| Details of the record | Practitioner who saved page 4 | `4, provider_no` | |
| Details of the record | Practitioner who saved page 5 | `5, provider_no` | |
| Details of the record | Practitioner who saved page 6 | `6, provider_no` | |

## Other differences

- `biologicalFatherSameCheck`: The box "same as partner" was never stored. It now shows whether both names are equal (COR-23).
