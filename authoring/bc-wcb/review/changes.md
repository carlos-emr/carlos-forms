# BC-WCB: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-67 | caption | Caption of w_estimate = 9: “> 20 days”. | Not changed. The same code is stored and sent. | not named in a test of this form |
| COR-100 | validation | A save without a date of injury (w_doi) is refused with “Enter the date of injury.”; the same for the date of service (w_servicedate). Nothing typed is lost; the draft keeps the report. No date of injury is suggested, neither today nor the date of service. An old report with an empty or zero date opens, says that no valid date is stored, can be read and printed, and is not changed by opening it. | Not changed. A filled-in day of entry cannot be told apart from a real date. To check: table wcb, w_doi = DATE(formCreated). | `bc-wcb.test.js` |
| COR-141 | behaviour | A saved report shows all parts. Without the stored tick “Form Needed” a sentence says why. The stored value stays. | Not changed. | not named in a test of this form |
| COR-142 | prefill | Ten digits, or eleven with a leading 1, are split into area code and number. Any other number leaves both boxes empty, and the page shows the number of the chart and asks to enter it. | Not changed. A saved report can have a wrong area code. | not named in a test of this form |
| COR-143 | caption | Title and window name “WorkSafeBC Physician's Report”; “BC-WCB” stays as an alias. | Not changed. | not named in a test of this form |
| COR-147 | prefill | A birth date of the chart that is no whole date is not used for a date or an age. The page names the parts that the chart has. The growth charts and bc-ar-2020 show the parts. | Not changed. A saved form can hold a birth date or an age that came from such a change. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Clinical answers | Billing no | `billing_no` | 0 |
| Clinical answers | Bill amount | `bill_amount` | 0.00 |
