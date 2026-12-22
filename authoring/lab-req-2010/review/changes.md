# Lab Req 2010: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-22 | prefill | New order: tick `female` when the chart sex begins with F, `male` when it begins with M, otherwise neither. Keep the text of the chart sex visible. Saved orders keep their marks. | Not changed. A saved tick stays; a tick that does not agree with the recorded sex is named on the page (COR-146). | `requisition.cjs` |
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-54 | print | When a letterhead is chosen, set clinicCity to city + space + province, without a space at the end when the province is missing. | Not changed. An order that has the joined word keeps it. | `lab-req-2010.test.js` |
| COR-125 | storage | A tick that is taken away is stored as not ticked. The print shows the ticks on the page, or the record that was saved just before the print. | Not changed. A tick in an old record may be one that somebody wanted to remove, and Yes and No can both be ticked. | `every-form.test.js` |
| COR-138 | prefill | No preset, hand-over or chart value ticks the boxes for insured and uninsured. When a preset wants to, the page says so once for each test. A stored order keeps both ticks when it has both; the print is refused until one is removed, and the page says so before. | Not changed. | not named in a test of this form |
| COR-146 | message | An addition. The page names a saved birth date that differs from its three boxes, a birth date that is not in the calendar, two ticks for the sex, a tick against the sex, and a tick without a recorded sex. All but the last also ask before the print. The boxes are printed as saved. | Not changed. | not named in a test of this form |
| COR-147 | prefill | A birth date of the chart that is no whole date is not used for a date or an age. The page names the parts that the chart has. The growth charts and bc-ar-2020 show the parts. | Not changed. A saved form can hold a birth date or an age that came from such a change. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Shown below the form when something is recorded there.

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Details of the record | Chart number as saved | `patientChartNo` | |
| Details of the record | Letterhead (number of the provider or program, -1 for the clinic) | `letterhead` | |
| Details of the record | Practitioner of the patient | `provName` | |
| Details of the record | Sex of the patient: male | `male` | |
| Details of the record | Sex of the patient: female | `female` | |
| Details of the record | Year of birth | `patientBirthYear` | |
| Details of the record | Month of birth | `patientBirthMth` | |
| Details of the record | Day of birth | `patientBirthDay` | |
| Details of the record | Last name | `patientLastName` | |
| Details of the record | First name | `patientFirstName` | |
| Details of the record | Name of the original form class | `form_class` | 0 |
| Details of the record | Command of the original page | `submit` | 0 |
| Clinical answers | Fecal occult blood | `m_fecalOccultBlood` | 0 |
| Clinical answers | Province of the health card | `province` |  |
| Clinical answers | Other tests, line 16 | `o_otherTests16` |  |
| Clinical answers | Other tests, line 15 | `o_otherTests15` |  |
| Clinical answers | Other tests, line 14 | `o_otherTests14` |  |
| Clinical answers | Other tests, line 13 | `o_otherTests13` |  |
| Clinical answers | Other tests, line 12 | `o_otherTests12` |  |
| Clinical answers | Other tests, line 11 | `o_otherTests11` |  |
| Clinical answers | Other tests, line 10 | `o_otherTests10` |  |
