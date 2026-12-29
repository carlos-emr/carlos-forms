# Vascular Tracker: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-11 | storage | For WC, HC, WHRB, HR, HT and WT on a reopened tracker: (1) untouched value: file it under the stored date `<type>Date`; the existing check for the same value, date and comment then prevents a second entry. Do not skip the write, because an earlier “Update” may never have filed it. (2) changed value or comment: set `<type>Date` to today before filing. (3) A stored value without a stored date: today, as before. All other readings (which carry a hidden date) stay as they are, see the open question on them. | Not changed. Readings that were already filed twice stay in the chart. | `vascular-tracker.test.js` |
| COR-26 | validation | Save only when every measurement check and the check of the visit date pass. Otherwise return to the form with the messages and the typed values. | Not changed. Values that were saved stay readable. | `vascular-tracker.test.js` |
| COR-42 | storage | Store diagnosis, the four note fields and all comments exactly as typed. | Not changed. Doubled apostrophes in old text are not repaired, because someone may have typed them. | `vascular-tracker.test.js` |
| COR-86 | prefill | Latest date of G590A or G591A for the patient from two places. New tables: billing_on_cheader1 joined with billing_on_item, status of claim and of item not D; the date is billing_on_item.service_date, or the billing date of the claim when the item has none. Old tables: billing joined with billingdetail, status not D, billing_date. Take the later of the two. No claim in either: no line. Text as before: date and “Flu Shot”. | Not changed. The line is not stored; it is looked up each time the form opens. An old record can now show a flu shot that it did not show before. | `vascular-tracker.test.js` |
| COR-101 | behaviour | A reading that was removed from the measurements stays removed when the form only repeats it (nothing about it changed since the form was opened, or since it was last filed in this window). The form is saved, and the clinician reads which measurement was not filed. A reading that is entered or changed in this window is filed, also when an equal one was removed before. Same reading = patient, type, instruction, value, comment and observed day, whoever entered it. Holds for every form that files its readings again at each save. | Not changed. | `vascular-tracker.test.js` |
| COR-131 | validation | A number is an optional sign, digits and an optional point. The date of a reading and the date of the visit are a day of the calendar with a four-digit year from 1900 and nothing after it. Everything else is refused with the message of the form. | Not changed. An old reading of this kind stays and can be saved again with “Save”. | `vascular-tracker.test.js` |
| COR-139 | storage | Stored results of the foot and eye examination, HbA1c and diabetes counselling stay unchanged through any other edit when the diagnosis is not ticked. Taking the tick away clears them as on the original page; setting it again in the same window brings them back. | Not changed. The older version still has the result. | `vascular-tracker.test.js` |
| COR-140 | storage | The common date and comment of feet, eyes and smoking are written only into the columns of answers that were entered or changed in this window, or into the whole group when the date or the comment itself was changed. All other columns keep their stored value. The page says when stored dates of a group differ. | Not changed. | `vascular-tracker.test.js` |
| COR-144 | storage | The typed date and comment of the eye examination are stored with its findings and filed with them. | Not changed. In records from OSCAR 19 the date of an eye finding is the day on which the form was begun. | `vascular-tracker.test.js` |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Shown below the form when something is recorded there.

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Details of the record | Exercise: date | `ExerDate` | |
| Details of the record | Diet: date | `DietDate` | |
| Details of the record | Feeling Sad, blue or depressed for 2 weeks or more: date | `DpScDate` | |
| Details of the record | Several periods of irritability, feeling filled with anxiety, or difficulty sleeping b/c of stress: date | `StScDate` | |
| Details of the record | Feeling lack of control over daily life: date | `LcCtDate` | |
| Details of the record | Any missed days or doses of meds: date | `MedGDate` | |
| Details of the record | Concerns about side effects or medication is not working: date | `MedNDate` | |
| Details of the record | Difficulty remembering to take meds: date | `MedRDate` | |
| Details of the record | Difficulty affording meds or getting refills on time: date | `MedADate` | |
| Details of the record | Blood Pressure: date | `BPDate` | |
| Details of the record | Waist Hip Ratio: date | `WHRBDate` | |
| Details of the record | Waist Circumference: date | `WCDate` | |
| Details of the record | Hip Circumference: date | `HCDate` | |
| Details of the record | Heart Rate: date | `HRDate` | |
| Details of the record | Height: date | `HTDate` | |
| Details of the record | Weight: date | `WTDate` | |
| Details of the record | Diet/Nutrition Counseling Given: date | `NtrCDate` | |
| Details of the record | Exercise Counseling Given: date | `ExeCDate` | |
| Details of the record | Smoking Cessation Counseling Given: date | `SmCCDate` | |
| Details of the record | Diabetes Counseling Given: date | `DiaCDate` | |
| Details of the record | Psychosocial Counseling Given: date | `PsyCDate` | |
| Details of the record | Other Counseling Given: date | `OthCDate` | |
| Details of the record | Cigarette Smoking History: date | `SmkHDate` | |
| Details of the record | Cigarette Smoking Cessation: date | `SmkCDate` | |
| Details of the record | Cigarette Smoking History: comments | `SmkHComments` | |
| Details of the record | Cigarette Smoking Cessation: comments | `SmkCComments` | |
| Details of the record | Foot Exam: Significant Pathology: date | `FTExDate` | |
| Details of the record | Foot Exam: Ischemia: date | `FTIsDate` | |
| Details of the record | Foot Exam: Ulcer: date | `FTUlDate` | |
| Details of the record | Foot Exam: Infection: date | `FTInDate` | |
| Details of the record | Foot Exam: Other Vascular Abnormality: date | `FTOtDate` | |
| Details of the record | Foot Exam: Referral made: date | `FTReDate` | |
| Details of the record | Foot Exam: Neuropathy: comments | `FTNeComments` | |
| Details of the record | Foot Exam: Ischemia: comments | `FTIsComments` | |
| Details of the record | Foot Exam: Ulcer: comments | `FTUlComments` | |
| Details of the record | Foot Exam: Infection: comments | `FTInComments` | |
| Details of the record | Foot Exam: Other Vascular Abnormality: comments | `FTOtComments` | |
| Details of the record | Foot Exam: Referral made: comments | `FTReComments` | |
| Details of the record | Eye Exam: Hypertensive Retinopathy: date | `iHypDate` | |
| Details of the record | Eye Exam: Other Vascular Abnormality: date | `iOthDate` | |
| Details of the record | Eye Exam: Referral Made: date | `iRefDate` | |
| Details of the record | Eye Exam: Hypertensive Retinopathy: comments | `iHypComments` | |
| Details of the record | Eye Exam: Other Vascular Abnormality: comments | `iOthComments` | |
| Details of the record | Eye Exam: Referral Made: comments | `iRefComments` | |
| Clinical answers | Waist Hip Ratio, number (earlier form) | `WHRValue` |  |
| Details of the record | Waist Hip Ratio, number, date (earlier form) | `WHRDate` |  |
| Clinical answers | Waist Hip Ratio, number, comments (earlier form) | `WHRComments` |  |
| Clinical answers | Eye Exam: Significant Pathology (earlier form) | `iExValue` |  |
| Details of the record | Eye Exam: Significant Pathology, date (earlier form) | `iExDate` |  |
| Clinical answers | Eye Exam: comments (earlier form) | `iExComments` |  |
| Details of the record | Waist Hip Ratio: last data when the form was saved | `WHRBLastData` |  |
| Details of the record | Waist Hip Ratio: date of the last data when the form was saved | `WHRBLastDataEnteredDate` |  |
