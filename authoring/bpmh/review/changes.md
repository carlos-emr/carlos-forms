# Best Possible Medication History (BPMH): what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-18 | prefill | When the directions are put together from amount, frequency and route, and the prescription is marked as needed (drugs.prn), add “as needed (PRN)” at the end, unless the frequency already contains PRN. Leave written directions exactly as they were written. | Not changed. A saved list keeps its text. | `bpmh.test.js` |
| COR-20 | prefill | Describe each reason from its own coding system, code and comment. ICD-9: patient-friendly text, else the ICD-9 description. Any other system, or no description: coding system and code. Never use text of another reason. Put each reason on its own line. | Not changed. A saved list keeps its text. | `bpmh.test.js` |
| COR-39 | prefill | New list: provider = signed-in provider, form date = day of preparation and saving. Saved list: the stored provider and date. | Not changed. A saved list keeps its name and date. | `bpmh.test.js` |
| COR-40 | prefill | Never add drugs.custom_instructions (a yes/no setting) to the directions. | Not changed. | `bpmh.test.js` |
| COR-87 | prefill | New list, care team member with category professional and role family physician: type 0 (provider) uses the contact id as provider number, as text and not as a whole number, in the provider table: formatted name, work phone and, when the provider's record has one, fax. Type 2 (contact) keeps the contact list, type 3 (specialist) keeps the specialist list. A person that is not found, or a missing phone or fax, gives empty text and no error. A saved list shows what was saved. | Not changed. **An old list can name the wrong physician**, with that person's telephone and fax number. | `bpmh.test.js` |
| COR-112 | print | The cross before “Patient was asked and is taking the non-prescription or natural health products …” is on the paper only when the box is ticked. For a list saved without this answer the paper says “not recorded”. The paper file must not hold the drawn cross. | Not changed. A new print of an old list loses the cross. | `bpmh.test.js` |
| COR-129 | caption | “For example, when to take it, …” and “Name, strength & form of medication …”. The other languages stay. | Not changed. | `bpmh.test.js`, `corrections.test.js` |
| COR-130 | caption | The label is “Date of Birth” without “(dd/mm/yyy)”, in all languages. The date stays year-month-day. | Not changed. | `bpmh.test.js` |
| COR-132 | behaviour | “Prepared on” and the day of the last save are written day first, dd/MM/yyyy, on the page and on paper. The second date is called “Last saved on”, not “Printed on”. | Not changed. The stored dates are right. An old paper has the month first. | `bpmh.test.js` |
| COR-135 | caption | Eleven Polish labels lose the letter “ź” at the end, where English has a colon: familyDr.fax, familyDr.name, familyDr.phone, notes, patient.allergies, patient.gender, patient.insurance, patient.name, patient.phone, preparedby, preparedon. | Not changed. | `bpmh.test.js` |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Shown below the form when something is recorded there.

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Details of the record | allergy.id | `id` | |
| Details of the record | allergy.severityOfReactionDesc | `severityOfReactionDesc` | |
| Details of the record | allergy.severityOfReaction | `severityOfReaction` | |
| Details of the record | allergy.typeDesc | `typeDesc` | |
| Details of the record | allergy.typeCode | `typeCode` | |
| Details of the record | allergy.onSetOfReactionDesc | `onSetOfReactionDesc` | |
| Details of the record | allergy.onsetOfReaction | `onsetOfReaction` | |
| Details of the record | allergy.startDateFormatted | `startDateFormatted` | |
| Details of the record | allergy.startDate | `startDate` | |
| Details of the record | allergy.startDateFormat | `startDateFormat` | |
| Details of the record | allergy.ageOfOnset | `ageOfOnset` | |
| Details of the record | allergy.lifeStageDesc | `lifeStageDesc` | |
| Details of the record | allergy.lifeStage | `lifeStage` | |
| Details of the record | allergy.entryDate | `entryDate` | |
| Details of the record | allergy.providerNo | `providerNo` | |
| Details of the record | allergy.lastUpdateDate | `lastUpdateDate` | |
| Details of the record | allergy.archived | `archived` | |
| Details of the record | allergy.position | `position` | |
| Details of the record | allergy.demographicNo | `demographicNo` | |
| Details of the record | allergy.allergyId | `allergyId` | |
| Details of the record | allergy.drugrefId | `drugrefId` | |
| Details of the record | allergy.hiclSeqno | `hiclSeqno` | |
| Details of the record | allergy.hicSeqno | `hicSeqno` | |
| Details of the record | allergy.agcsp | `agcsp` | |
| Details of the record | allergy.agccs | `agccs` | |
| Details of the record | allergy.regionalIdentifier | `regionalIdentifier` | |
| Details of the record | allergy.integratorResult | `integratorResult` | |
| Details of the record | allergy.auditString | `auditString` | |
| Details of the record | allergy.allergyDisp | `allergyDisp` | |
| Details of the record | allergy.nonDrug | `nonDrug` | |
| Details of the record | allergy.reactionType | `reactionType` | |
| Details of the record | allergy.atc | `atc` | |
| Details of the record | allergy.pharmacological | `pharmacological` | |
| Details of the record | allergy.chemical | `chemical` | |
| Details of the record | allergy.substance | `substance` | |
| Details of the record | allergy.persistent | `persistent` | |
| Details of the record | medicine.id | `id` | |
| Details of the record | medicine.dispenseUnitUnconfirmed | `dispenseUnitUnconfirmed` | |
| Details of the record | medicine.conflictingWrittenQuantity | `conflictingWrittenQuantity` | |
| Details of the record | medicine.conflictingChartQuantity | `conflictingChartQuantity` | |
| Details of the record | medicine.recordedMinimumOnly | `recordedMinimumOnly` | |
| Details of the record | medicine.recordedMaximumOnly | `recordedMaximumOnly` | |
| Details of the record | medicine.special | `special` | |
| Details of the record | medicine.repeat | `repeat` | |
| Details of the record | medicine.reviewedVersion | `reviewedVersion` | |
| Details of the record | medicine.reviewChanged | `reviewChanged` | |
| Details of the record | medicine.conflictingWrittenRepeats | `conflictingWrittenRepeats` | |
| Details of the record | medicine.conflictingChartRepeats | `conflictingChartRepeats` | |
| Details of the record | medicine.genericName | `genericName` | |
| Details of the record | medicine.customName | `customName` | |
| Details of the record | medicine.dosage | `dosage` | |
| Details of the record | medicine.drugForm | `drugForm` | |
| Details of the record | medicine.takeMin | `takeMin` | |
| Details of the record | medicine.takeMax | `takeMax` | |
| Details of the record | medicine.unit | `unit` | |
| Details of the record | medicine.method | `method` | |
| Details of the record | medicine.route | `route` | |
| Details of the record | medicine.freqCode | `freqCode` | |
| Details of the record | medicine.prn | `prn` | |
| Details of the record | medicine.duration | `duration` | |
| Details of the record | medicine.durUnit | `durUnit` | |
| Details of the record | medicine.quantity | `quantity` | |
| Details of the record | medicine.special_instruction | `special_instruction` | |
| Details of the record | medicine.customInstructions | `customInstructions` | |
| Details of the record | medicine.customNote | `customNote` | |
| Details of the record | medicine.comment | `comment` | |
| Details of the record | medicine.comments | `comments` | |
| Details of the record | medicine.codingSystem | `codingSystem` | |
| Details of the record | medicine.code | `code` | |
| Details of the record | medicine.atc | `atc` | |
| Details of the record | medicine.position | `position` | |
| Details of the record | medicine.demographicId | `demographicId` | |
| Details of the record | medicine.outsideProviderName | `outsideProviderName` | |
| Details of the record | medicine.outsideProviderOhip | `outsideProviderOhip` | |

## Other differences

- `bpmhReportedMedication`: A sample of the answer in one row. It is now medicine.reportedMedication of the group medicines.
- `bpmhReportedUse`: A sample of the answer in one row. It is now medicine.patientReportedUse of the group medicines.
- `bpmhInstruction`: A sample of the answer in one row. It is now medicine.instruction of the group medicines.
