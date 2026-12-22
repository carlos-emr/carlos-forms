# BC-AR 2012: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-08 | calculation | pg1_eddByDate = pg1_lmp + 280 calendar days, calculated from the date alone (no time of day, no time zone, not built on today's date). Keep the output format d/m/yyyy of the form. Calculate only when the user asks for it, never on opening. | Not changed. In old records the due date by dates may not fit the last period. Comparing the two dates finds them. | `antenatal-suite.cjs` |
| COR-12 | validation | On pages 2 and 3 refuse to save when any date field holds an impossible date, and name the field. Page 1 already did this. Blank dates are allowed. An unusual value that is already stored must still open and must not block saving unless that field is edited. | Not changed. A date that was moved cannot be recognised afterwards. | `antenatal-suite.cjs` |
| COR-24 | storage | Bind to the real column names: pg1_disVBAC (2003); ar2_topVBAC (2007 and 2012, pages 2 and 3); pg2_FM1 to pg2_FM16 (2007, page 2); Section8DATE and Section8SIGNATURE (newborn 2008, page 1). Do not rename columns. | Not changed. What was lost cannot be recovered from the newest version; an earlier saved version may still have it. | not named in a test of this form |
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-46 | print | Print of the risk sheet: no mark at 394,249 for ar2_riskObesity. When it is ticked, print “BMI over 30 (Obesity)” beside the paper heading “OBESITY (BMI > 30)” if it fits, otherwise on the continuation page. | Not changed. A new print of an old record loses the false mark. | not named in a test of this form |
| COR-47 | print | Combined print (page 1 and 2, and all): add page 3 when any pg3_ answer is present. The date of the form (pg3_formDate) alone does not count. | Not changed. A new print of an old record may have one page more. A page 3 that holds only its own date does not add an empty page. | `antenatal-suite.cjs` |
| COR-48 | print | Both versions of the second page (bcar2PrintCfgPg1_2012 and bcar2PrintCfgPg2_2012): print an X for ar2_labEdinN at 338,223, same font and size as ar2_labEdinY at 312,223. | Not changed. A new print of an old record shows the “No”. | not named in a test of this form |
| COR-51 | print | Print of page 1: no mark at 487,631 for pg1_disMatPat. When it is ticked, print “Maternity pathway discussed” on the continuation page. Do not add a screen question for the paper's breastfeeding topic; that is Q-08. | Not changed. A new print of an old record loses the false mark. | not named in a test of this form |
| COR-52 | print | Draw every pair of values. Do not use the horizontal position as a key. | Not changed. A new print of an old record may show a point that was missing. | not named in a test of this form |
| COR-62 | caption | Heading above ar2_labGGTDate and ar2_labGGTRes (and the copies with _2): “3 hour GTT”. Printed text in words: “Three-hour GTT date” and “Three-hour GTT result”. Column names stay. | Not changed. The date and the result stay in their place. | `corrections.test.js` |
| COR-74 | caption | Language picker for pg1_langPref: “Hindu” becomes “Hindi”, as text and as inserted value. | Not changed. A saved “Hindu” stays as it is, on the screen and on the print. | `antenatal-suite.cjs` |
| COR-91 | behaviour | A date box whose column holds a date accepts only a valid date in its own order, and says so; never a silent other date | Not changed. | not named in a test of this form |
| COR-92 | print | Points of the symphysis-fundus height chart on the scale of the printed grid: origin x 67.3, width 110.8 (16-40 weeks), origin y 747.8, height 131.3 (11-40 cm) | Not changed. Reprints differ from older paper. | not named in a test of this form |
| COR-95 | behaviour | A date question refuses a text that is no real date in the order of the form, with a message, and keeps the typed text in the box. A text question keeps what was typed. Leaving a box never changes a typed text into another day or empties it. | Not changed. A changed date cannot be recognised afterwards. | `every-form.test.js` |
| COR-102 | calculation | The age of a visit is counted from the due date that stands on the page. When the box holds no valid date, a message says so and no age is written. The BMI of a visit (2012) uses the height that stands on the page. The age of the patient at the due date (2007, 2012) uses the due date that stands on the page. | Not changed. An old record can hold an age that does not fit its due date, or a BMI that does not fit its height. | not named in a test of this form |
| COR-103 | calculation | An empty box stays empty. Text that is not a number stays as it is, and a message says so. | Not changed. A weight of 0 or “NaN” in an old record can come from this. | not named in a test of this form |
| COR-104 | validation | The box says at once that it takes whole numbers only. Nothing is rounded without a word. | Not changed. | not named in a test of this form |
| COR-117 | print | A fundal height that the chart cannot show (weeks 16 to 40, 11 to 40 cm) puts the sign † at the chart and is listed on the last page with its week. | Not changed. A new print of an old record may have the sign and one page more. | not named in a test of this form |
| COR-125 | storage | A tick that is taken away is stored as not ticked. The print shows the ticks on the page, or the record that was saved just before the print. | Not changed. A tick in an old record may be one that somebody wanted to remove, and Yes and No can both be ticked. | `antenatal-suite.cjs`, `every-form.test.js` |
| COR-126 | print | In “Print AR1 & AR2” and “Print All” the points of the fundal height stand in the chart of Part 2 and nowhere else. | Not changed. A new print of an old record shows the points in the chart. | `antenatal-suite.cjs` |
| COR-127 | caption | The words of the published scale: 1 “Not quite so much now”, 6 “Yes, most of the time I haven't been able to cope at all”, 9 “No, never”, 10 “occurred”. The French words of original CARLOS stay; Spanish, Polish and Portuguese have the English words there. | Not changed. The answer and the total stay. | `antenatal-suite.cjs` |
| COR-128 | print | An addition. When all questions are answered and the saved total is another number than their sum, the paper has a sign beside the total and a sentence on the last page, and on the page the same sentence stands beside the total. The saved total itself stays. | Not changed. | `antenatal-suite.cjs` |
| COR-134 | storage | A question without an answer is stored as NULL at every save of every page, and an empty total and an empty number of drinks too. An old record is shown as stored. Each stored 0 that the old program may have stored (an earlier version of the record has no answer there) has a mark beside its question, question 10 first of all. | Not changed. A saved 0 may be an answer that nobody gave, also at question 10. Query: docs/native-forms/review/edinburgh-scale-zeros.sql. | `antenatal-suite.cjs` |
| COR-147 | prefill | A birth date of the chart that is no whole date is not used for a date or an age. The page names the parts that the chart has. The growth charts and bc-ar-2020 show the parts. | Not changed. A saved form can hold a birth date or an age that came from such a change. | not named in a test of this form |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Shown below the form when something is recorded there.

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Clinical answers | Maternal prenatal screen: comments (page 3) | `pg3_probComment` | |
| Clinical answers | Copy sent to hospital at 20 weeks (page 3) | `pg3_SentHosp20` | |
| Clinical answers | Copy given to patient at 20 weeks (page 3) | `pg3_toPatient20` | |
| Clinical answers | Obstetrical history: abortion | `pg1_abortion` |  |
| Clinical answers | IVF pregnancy (column that no page of the form used) | `pg1_IFVpregnancy` | 0 |
| Clinical answers | IVF pregnancy: details | `pg1_IFVpregnancySpec` |  |
| Clinical answers | Medical history: RESP. OR CV: No | `pg1_cvOrResp` | 0 |
| Clinical answers | Medical history: RESP. OR CV: yes (specify) | `pg1_cvOrRespSpec` |  |
| Clinical answers | Smoking (before pregnancy) | `pg1_smokeBef` | 0 |
| Clinical answers | HBsAg: results | `ar2_labHBsAg` |  |
| Clinical answers | Maternal prenatal screen: comments | `pg2_probComment` |  |
| Clinical answers | Topics: fetal movement | `ar2_topMove` | 0 |
| Clinical answers | Copy sent to hospital at 20 weeks | `pg2_SentHosp20` | 0 |
| Clinical answers | Copy given to patient at 20 weeks | `pg2_toPatient20` | 0 |
