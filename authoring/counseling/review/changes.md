# Counseling: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-29 | prefill | Saved note: read p_* (patient) and cl_* (clinic) from the row, show, print and save them unchanged; leave a stored blank blank. New note: fill them from the chart and the clinic. | Not changed. Notes that were saved again in the past already have the later details; their earlier versions keep the old ones. | `counseling.test.js` |
| COR-41 | prefill | New note: join only the parts of the address that are not blank. | Not changed. A saved “null” stays. | `counseling.test.js` |
| COR-120 | print | A note that does not fit inside the frame is printed completely on an additional page, and the first page says so. Nothing is printed over the frame. | Not changed. A new print of an old note shows all of it. | `counseling.test.js` |
| COR-147 | prefill | A birth date of the chart that is no whole date is not used for a date or an age. The page names the parts that the chart has. The growth charts and bc-ar-2020 show the parts. | Not changed. A saved form can hold a birth date or an age that came from such a change. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Details of the record | Name of the clinician | `doc_name` |  |
| Clinical answers | Referral number of the specialist | `billingreferral_no` |  |
| Clinical answers | To | `t_name` |  |
| Clinical answers | To, second line | `t_name2` |  |
| Clinical answers | To: address | `t_address1` |  |
| Clinical answers | To: address, second line | `t_address2` |  |
| Clinical answers | To: phone | `t_phone` |  |
| Clinical answers | To: fax | `t_fax` |  |
| Clinical answers | Date of the consultation | `consultTime` |  |
