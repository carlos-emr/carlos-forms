# Annual: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-124 | print | Every page from the second one on has the name, the date of birth and the health number at the top, or the chart number. Women's review of the annual exam; assessment, outcome and referral of mental health. | Not changed. A new print of an old record has the line. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Shown below the form when something is recorded there.

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Clinical answers | Screening: mammogram | `mammogram` | |
| Clinical answers | Screening: breast self exam | `breast` | |
| Clinical answers | Screening: Pap smear | `pap` | |
| Clinical answers | Screening (female): immunization | `femaleImmunization` | |
| Clinical answers | Screening: pre-contraceptive counselling | `precontraceptive` | |
| Clinical answers | Screening (female): cardiac risk factors | `femaleCardiac` | |
| Clinical answers | Screening: osteoporosis | `osteoporosis` | |
| Clinical answers | Screening (female): other 1, ticked | `femaleOther1c` | |
| Clinical answers | Screening (female): other 1 | `femaleOther1` | |
| Clinical answers | Screening (female): other 2, ticked | `femaleOther2c` | |
| Clinical answers | Screening (female): other 2 | `femaleOther2` | |
| Clinical answers | Screening: rectal exam | `rectal` | 0 |
| Clinical answers | Screening (male): cardiac risk factors | `maleCardiac` | 0 |
| Clinical answers | Screening (male): immunization | `maleImmunization` | 0 |
| Clinical answers | Screening (male): other 1, ticked | `maleOther1c` | 0 |
| Clinical answers | Screening (male): other 1 | `maleOther1` |  |
| Clinical answers | Screening (male): other 2, ticked | `maleOther2c` | 0 |
| Clinical answers | Screening (male): other 2 | `maleOther2` |  |
