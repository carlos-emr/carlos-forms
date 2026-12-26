# Mental Health: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-35 | prefill | Join only the parts that are not blank: health number and version; street, city, province and postal code. No stray commas or spaces for a missing part. | Not affected. Only new forms are filled. | `mental-health.test.js` |
| COR-50 | print | Print, with the captions of the screen. Referral: r_rpsOther, r_rpiOther, r_rmpiOther, r_irOther, r_armOther. Assessment: a_formDate, a_specialist, a_apsOther, a_apiOther, a_ampiOther, a_tpOther. Outcome: o_numVisits, o_formDate, o_specialist, o_spOther, o_peOther, o_dOther, o_pnsOther. Each “Other” text stands with its list. | Not changed. A new print of an old record shows more than the first one. | `mental-health.test.js` |
| COR-78 | caption | Visible words only: Somatic, Homicidal, substance, counselling, counsellor, assistance, Disposition. The record stores the position in the list, so the number of lines and their order must not change. | Not changed. | `corrections.test.js`, `mental-health.test.js` |
| COR-124 | print | Every page from the second one on has the name, the date of birth and the health number at the top, or the chart number. Women's review of the annual exam; assessment, outcome and referral of mental health. | Not changed. A new print of an old record has the line. | not named in a test of this form |
| COR-147 | prefill | A birth date of the chart that is no whole date is not used for a date or an age. The page names the parts that the chart has. The growth charts and bc-ar-2020 show the parts. | Not changed. A saved form can hold a birth date or an age that came from such a change. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Nothing.
