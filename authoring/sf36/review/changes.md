# Appendix K: Health Status Questionnaire (SF36) - Health and Daily Activities: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-97 | storage | The tick “Yes, limited a lot” of “Bathing and dressing yourself” is stored in Q3jYesLot and shown again | Not changed. The box is empty in every old record; that is no answer. | `sf36.test.js` |
| COR-98 | caption | Only these words: “Some the Time” → “Some of the Time” (questions 9 and 10), “A litte of the time” → “A little of the time” (questions 4 and 5, caregiver only), “Some what” → “Somewhat” (question 12), “problmes” → “problems” (question 5), “Walking one blocks” → “Walking one block” (question 3i). Nothing else of the wording of the SF-36 changes. | Not changed. | `corrections.test.js`, `sf36.test.js` |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Shown below the form when something is recorded there.

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Details of the record | Study ID | `studyID` | |
