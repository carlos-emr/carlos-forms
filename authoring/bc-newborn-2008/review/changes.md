# BC-NewBorn 2008: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-16 | prefill | Select exactly the option whose value equals the stored Section4DeliveryType. Blank or NULL selects the empty option. | Not changed. A saved “Vacuum and Forceps” or a blank may come from this mistake and can be compared with the birth summary. | `births.test.js` |
| COR-24 | storage | Bind to the real column names: pg1_disVBAC (2003); ar2_topVBAC (2007 and 2012, pages 2 and 3); pg2_FM1 to pg2_FM16 (2007, page 2); Section8DATE and Section8SIGNATURE (newborn 2008, page 1). Do not rename columns. | Not changed. What was lost cannot be recovered from the newest version; an earlier saved version may still have it. | `births-paper.test.js` |
| COR-33 | prefill | Bind the box to SIGNATUREPg3 for reading and saving. Never fill it from SIGNATURE. | Not changed. In older records the name on page 3 may be a copy from page 2. | `births.test.js` |
| COR-34 | storage | Page 2: the discharge examination box is SIGNATURE, section 9 is Section9Signature. | Not changed. For records from CARLOS the discharge signature stays blank; it is not filled from section 9. | `births.test.js` |
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-93 | behaviour | Save and Exit saves the record also after a print; printing never changes where a save goes | Not changed. What was not saved cannot be recovered. | `births.test.js` |
| COR-95 | behaviour | A date question refuses a text that is no real date in the order of the form, with a message, and keeps the typed text in the box. A text question keeps what was typed. Leaving a box never changes a typed text into another day or empties it. | Not changed. A changed date cannot be recognised afterwards. | `every-form.test.js` |
| COR-113 | print | Page 1, section 7: each “Yes” at x 214 and each “No” at x 197, for all six questions. | Not changed. The saved record is right; paper printed until now says the opposite of it. A new print is right. | `births-paper.test.js` |
| COR-116 | print | All three sheets: c_city on its own line of the address label, province and postal code below it. | Not changed. A new print of an old record shows the city. | `births-paper.test.js` |
| COR-125 | storage | A tick that is taken away is stored as not ticked. The print shows the ticks on the page, or the record that was saved just before the print. | Not changed. A tick in an old record may be one that somebody wanted to remove, and Yes and No can both be ticked. | `births-paper.test.js`, `every-form.test.js` |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

| Group | Answer | Column | Default of the column |
|---|---|---|---|
| Clinical answers | Last name | `LastName` |  |
| Clinical answers | Hearing screening date, page 2 (page 2) | `Section9DatePg2` |  |
| Clinical answers | Hearing screening yes, page 2 (page 2) | `Section9YesPg2` | 0 |
| Clinical answers | Hearing screening: Passed, page 2 (page 2) | `Section9PassedPg2` | 0 |
| Clinical answers | Hearing screening: Passed with Risk Factors for Delayed Onset, page 2 (page 2) | `Section9PassedWithRiskFactorPg2` | 0 |
| Clinical answers | Hearing screening no, page 2 (page 2) | `Section9NoPg2` | 0 |
| Clinical answers | Hearing screening: Declined, page 2 (page 2) | `Section9DeclinedPg2` | 0 |
| Clinical answers | Hearing screening N/A, page 2 (page 2) | `Section9NAPg2` | 0 |
| Clinical answers | Hearing screening comment, page 2 (page 2) | `Section9CommentPg2` |  |
| Clinical answers | Hearing screening: Additional Screening, page 2 (page 2) | `Section9AdditionalScreeningPg2` | 0 |
| Clinical answers | Hearing screening: Diagnostic Assessment, page 2 (page 2) | `Section9DiagnosticAssessmentPg2` | 0 |
| Clinical answers | Hearing screening other, page 2 (page 2) | `Section9OtherPg2` | 0 |
| Clinical answers | Hearing screening other details, page 2 (page 2) | `Section9OtherCommentPg2` |  |
| Clinical answers | Hearing screening print name, page 2 (page 2) | `Section9PrintNamePg2` |  |
| Clinical answers | Hearing screening signature, page 2 (page 2) | `Section9SignaturePg2` |  |
| Clinical answers | Metabolic screening date, page 2 (page 2) | `Section10DatePg2` |  |
| Clinical answers | Blood Dot Card Collected: Age (h), page 2 (page 2) | `Section10MetabolicScreeningAgePg2` |  |
| Clinical answers | Metabolic Screening Yes, page 2 (page 2) | `Section10MetabolicScreeningYesPg2` | 0 |
| Clinical answers | Metabolic Screening No, page 2 (page 2) | `Section10MetabolicScreeningNoPg2` | 0 |
| Clinical answers | Metabolic Screening Comment, page 2 (page 2) | `Section10MetabolicScreeningCommentPg2` |  |
| Clinical answers | Bilirubin Screening: Age (h), page 2 (page 2) | `Section10MetabolicScreeningBilirubinScreeningAgePg2` |  |
| Clinical answers | Bilirubin Screening Yes, page 2 (page 2) | `Section10MetabolicScreeningBilirubinScreeningYesPg2` | 0 |
| Clinical answers | Bilirubin Screening No, page 2 (page 2) | `Section10MetabolicScreeningBilirubinScreeningNoPg2` | 0 |
| Clinical answers | Bilirubin Screening Comment, page 2 (page 2) | `Section10MetabolicScreeningBilirubinScreeningCommentPg2` |  |
| Clinical answers | Prophylaxis date, page 2 (page 2) | `Section11DatePg2` |  |
| Clinical answers | HBsAg prophylaxis indicated yes, page 2 (page 2) | `Section11HBsAgYesPg2` | 0 |
| Clinical answers | HBsAg prophylaxis indicated no, page 2 (page 2) | `Section11HBsAgNoPg2` | 0 |
| Clinical answers | HBIG Given, page 2 (page 2) | `Section11HBsAgVaccinePg2` | 0 |
| Clinical answers | Hepatitis B Vaccine Given, page 2 (page 2) | `Section11HepatitisBPg2` | 0 |
| Clinical answers | HIV prophylaxis indicated yes, page 2 (page 2) | `Section11HIVYesPg2` | 0 |
| Clinical answers | HIV prophylaxis indicated no, page 2 (page 2) | `Section11HIVNoPg2` | 0 |
| Clinical answers | HIV Prophylaxis Initiated, page 2 (page 2) | `Section11HIVInitiatedPg2` | 0 |
| Clinical answers | Group B strep prophylaxis yes, page 2 (page 2) | `Section11StrepYesPg2` | 0 |
| Clinical answers | Group B strep prophylaxis no, page 2 (page 2) | `Section11StrepNoPg2` | 0 |
| Clinical answers | Prophylaxis comment, page 2 (page 2) | `Section11CommentPg2` |  |
| Clinical answers | Newborn nutrition date, page 2 (page 2) | `Section12DatePg2` |  |
| Clinical answers | Breastfeeding initiated ≤1 h, page 2 (page 2) | `Section121hPg2` | 0 |
| Clinical answers | Breastfeeding initiated >1-2 h, page 2 (page 2) | `Section12_1_2hPg2` | 0 |
| Clinical answers | Breastfeeding initiated >2-24 h, page 2 (page 2) | `Section12_2_24hPg2` | 0 |
| Clinical answers | Breastfeeding initiated > 24 h, page 2 (page 2) | `Section12_g24hPg2` | 0 |
| Clinical answers | Breastfeeding initiated N/A, page 2 (page 2) | `Section12NAPg2` | 0 |
| Clinical answers | Newborn nutrition comment, page 2 (page 2) | `Section12CommentPg2` |  |
| Clinical answers | Nutrition exclusive breastmilk, page 2 (page 2) | `Section12ExclusiveBreastmilkPg2` | 0 |
| Clinical answers | Nutrition partial breastmilk, page 2 (page 2) | `Section12PartialBreastmilkPg2` | 0 |
| Clinical answers | Nutrition breastmilk substitute, page 2 (page 2) | `Section12BreasmilkSubstitutePg2` | 0 |
| Clinical answers | Supplementation indication, page 2 (page 2) | `Section12SupplementationPg2` |  |
| Clinical answers | ACoRN Sequences Initiated: Yes, page 2 (page 2) | `ProblemListYesPg2` | 0 |
| Clinical answers | ACoRN Sequences Initiated: No, page 2 (page 2) | `ProblemListNoPg2` | 0 |
| Clinical answers | ACoRN Sequences: See Narrative Notes, page 2 (page 2) | `ProblemListSeeNotesPg2` | 0 |
| Clinical answers | Problem 1 date, page 2 (page 2) | `Section13Note1DatePg2` |  |
| Clinical answers | Problem 2 date, page 2 (page 2) | `Section13Note2DatePg2` |  |
| Clinical answers | Problem 3 date, page 2 (page 2) | `Section13Note3DatePg2` |  |
| Clinical answers | Problem 1 description, page 2 (page 2) | `Section13NotePg2` |  |
| Clinical answers | Problem 2 description, page 2 (page 2) | `Section13Note2Pg2` |  |
| Clinical answers | Problem 3 description, page 2 (page 2) | `Section13Note3Pg2` |  |
| Clinical answers | Problem 1 resolution date, page 2 (page 2) | `Section13Note1DateResolvedPg2` |  |
| Clinical answers | Problem 2 resolution date, page 2 (page 2) | `Section13Note2DateResolvedPg2` |  |
| Clinical answers | Problem 3 resolution date, page 2 (page 2) | `Section13Note3DateResolvedPg2` |  |
| Clinical answers | Progress note 1 date, page 2 (page 2) | `Section14Date1Pg2` |  |
| Clinical answers | Progress note 2 date, page 2 (page 2) | `Section14Date2Pg2` |  |
| Clinical answers | Progress note 3 date, page 2 (page 2) | `Section14Date3Pg2` |  |
| Clinical answers | Progress note 4 date, page 2 (page 2) | `Section14Date4Pg2` |  |
| Clinical answers | Progress note 5 date, page 2 (page 2) | `Section14Date5Pg2` |  |
| Clinical answers | Progress note 6 date, page 2 (page 2) | `Section14Date6Pg2` |  |
| Clinical answers | Progress note 7 date, page 2 (page 2) | `Section14Date7Pg2` |  |
| Clinical answers | Progress note 8 date, page 2 (page 2) | `Section14Date8Pg2` |  |
| Clinical answers | Progress note 1 text, page 2 (page 2) | `Section14ProgressNotes1Pg2` |  |
| Clinical answers | Progress note 2 text, page 2 (page 2) | `Section14ProgressNotes2Pg2` |  |
| Clinical answers | Progress note 3 text, page 2 (page 2) | `Section14ProgressNotes3Pg2` |  |
| Clinical answers | Progress note 4 text, page 2 (page 2) | `Section14ProgressNotes4Pg2` |  |
| Clinical answers | Progress note 5 text, page 2 (page 2) | `Section14ProgressNotes5Pg2` |  |
| Clinical answers | Progress note 6 text, page 2 (page 2) | `Section14ProgressNotes6Pg2` |  |
| Clinical answers | Progress note 7 text, page 2 (page 2) | `Section14ProgressNotes7Pg2` |  |
| Clinical answers | Progress note 8 text, page 2 (page 2) | `Section14ProgressNotes8Pg2` |  |
| Clinical answers | Newborn age ≤12h, page 2 (page 2) | `Section1512hPg2` | 0 |
| Clinical answers | Newborn age 13-24 h, page 2 (page 2) | `Section151314hPg2` | 0 |
| Clinical answers | Newborn age 25-48 h, page 2 (page 2) | `Section152548hPg2` | 0 |
| Clinical answers | Newborn age 49-72 h, page 2 (page 2) | `Section154972hPg2` | 0 |
| Clinical answers | Newborn age >72 h, page 2 (page 2) | `Section15GT72Pg2` | 0 |
| Clinical answers | Discharge examination: Head circumference (cm), page 2 (page 2) | `Section15HCPg2` |  |
| Clinical answers | Discharge examination: Weight (g), page 2 (page 2) | `Section15WeightPg2` |  |
| Clinical answers | Discharge examination: Weight loss (%), page 2 (page 2) | `Section15WeightLossPg2` |  |
| Clinical answers | Discharge 1. GENERAL APPEARANCE Normal, page 2 (page 2) | `Section15GeneralNormalPg2` | 0 |
| Clinical answers | Discharge 1. GENERAL APPEARANCE Abnormal, page 2 (page 2) | `Section15GeneralAbnormalPg2` | 0 |
| Clinical answers | Discharge 1. GENERAL APPEARANCE Comment, page 2 (page 2) | `Section15GeneralCommentPg2` |  |
| Clinical answers | Discharge 2. SKIN Normal, page 2 (page 2) | `Section15SkinNormalPg2` | 0 |
| Clinical answers | Discharge 2. SKIN Abnormal, page 2 (page 2) | `Section15SkinAbnormalPg2` | 0 |
| Clinical answers | Discharge 2. SKIN Comment, page 2 (page 2) | `Section15SkinCommentPg2` |  |
| Clinical answers | Discharge 3. HEAD Normal, page 2 (page 2) | `Section15HeadNormalPg2` | 0 |
| Clinical answers | Discharge 3. HEAD Abnormal, page 2 (page 2) | `Section15HeadAbnormalPg2` | 0 |
| Clinical answers | Discharge 3. HEAD Comment, page 2 (page 2) | `Section15HeadCommentPg2` |  |
| Clinical answers | Discharge 4. EENT Normal, page 2 (page 2) | `Section15EENTNormalPg2` | 0 |
| Clinical answers | Discharge 4. EENT Abnormal, page 2 (page 2) | `Section15EENTAbnormalPg2` | 0 |
| Clinical answers | Discharge 4. EENT Comment, page 2 (page 2) | `Section15EENTCommentPg2` |  |
| Clinical answers | Discharge 5. RESPIRATORY Normal, page 2 (page 2) | `Section15RespiratoryNormalPg2` | 0 |
| Clinical answers | Discharge 5. RESPIRATORY Abnormal, page 2 (page 2) | `Section15RespiratoryAbnormalPg2` | 0 |
| Clinical answers | Discharge 5. RESPIRATORY Comment, page 2 (page 2) | `Section15RespiratoryCommentPg2` |  |
| Clinical answers | Discharge 6. CVS Normal, page 2 (page 2) | `Section15CVSNormalPg2` | 0 |
| Clinical answers | Discharge 6. CVS Abnormal, page 2 (page 2) | `Section15CVSAbnormalPg2` | 0 |
| Clinical answers | Discharge 6. CVS Comment, page 2 (page 2) | `Section15CVSCommentPg2` |  |
| Clinical answers | Discharge 7. ABDOMEN Normal, page 2 (page 2) | `Section15AbdomenNormalPg2` | 0 |
| Clinical answers | Discharge 7. ABDOMEN Abnormal, page 2 (page 2) | `Section15AbdomenAbnormalPg2` | 0 |
| Clinical answers | Discharge 7. ABDOMEN Comment, page 2 (page 2) | `Section15AbdomenCommentPg2` |  |
| Clinical answers | Discharge 8. UMBILICAL CORD Normal, page 2 (page 2) | `Section15UnbilicalCordNormalPg2` | 0 |
| Clinical answers | Discharge 8. UMBILICAL CORD Abnormal, page 2 (page 2) | `Section15UnbilicalCordAbnormalPg2` | 0 |
| Clinical answers | Discharge 8. UMBILICAL CORD Comment, page 2 (page 2) | `Section15UnbilicalCordCommentPg2` |  |
| Clinical answers | Discharge 9. GENITO-RECTAL Normal, page 2 (page 2) | `Section15GenitorectalNormalPg2` | 0 |
| Clinical answers | Discharge 9. GENITO-RECTAL Abnormal, page 2 (page 2) | `Section15GenitorectalAbnormalPg2` | 0 |
| Clinical answers | Discharge 9. GENITO-RECTAL Comment, page 2 (page 2) | `Section15GenitorectalCommentPg2` |  |
| Clinical answers | Discharge 10. MUSCULO-SKELETAL Normal, page 2 (page 2) | `Section15MusculoskeletalNormalPg2` | 0 |
| Clinical answers | Discharge 10. MUSCULO-SKELETAL Abnormal, page 2 (page 2) | `Section15MusculoskeletalAbnormalPg2` | 0 |
| Clinical answers | Discharge 10. MUSCULO-SKELETAL Comment, page 2 (page 2) | `Section15MusculoskeletalCommentPg2` |  |
| Clinical answers | Discharge 11. NEURO-LOGICAL Normal, page 2 (page 2) | `Section15NeurologicalNormalPg2` | 0 |
| Clinical answers | Discharge 11. NEURO-LOGICAL Abnormal, page 2 (page 2) | `Section15NeurologicalAbnormalPg2` | 0 |
| Clinical answers | Discharge 11. NEURO-LOGICAL Comment, page 2 (page 2) | `Section15NeurologicalCommentPg2` |  |
| Clinical answers | Discharge OTHER Normal, page 2 (page 2) | `Section15OtherNormalPg2` | 0 |
| Clinical answers | Discharge OTHER Abnormal, page 2 (page 2) | `Section15OtherAbnormalPg2` | 0 |
| Clinical answers | Discharge OTHER Comment, page 2 (page 2) | `Section15OtherCommentPg2` |  |
| Clinical answers | Discharge examination date, page 2 (page 2) | `DatePg2` |  |
| Clinical answers | Discharge examination signature MD/RM, page 2 (page 2) | `SIGNATUREPg2` |  |
| Clinical answers | 16. STATUS AT DISCHARGE, page 2 (page 2) | `Section16TextPg2` |  |
| Clinical answers | At discharge: Exclusive Breastmilk, page 2 (page 2) | `Section16ExclusivePg2` | 0 |
| Clinical answers | At discharge: Partial Breastmilk, page 2 (page 2) | `Section16PartialPg2` | 0 |
| Clinical answers | At discharge: Breastmilk Substitute, page 2 (page 2) | `Section16SubstitutePg2` | 0 |
| Clinical answers | At discharge: breastmilk comment, page 2 (page 2) | `Section16CommentPg2` |  |
| Clinical answers | PROBLEMS REQUIRING FOLLOWUP, page 2 (page 2) | `ProblemsrequiringFollowupPg2` |  |
| Clinical answers | Discharged to HOME, page 2 (page 2) | `Section17HomePg2` | 0 |
| Clinical answers | Discharged to ADOPTION, page 2 (page 2) | `Section17AdoptionPg2` | 0 |
| Clinical answers | Discharged to FOSTER HOME, page 2 (page 2) | `Section17FosterPg2` | 0 |
| Clinical answers | Discharged to OTHER HOSPITAL, page 2 (page 2) | `Section17OtherHospitalPg2` | 0 |
| Clinical answers | Specify other hospital, page 2 (page 2) | `Section17OtherHospitalSpecifyPg2` |  |
| Clinical answers | Discharged to other destination, page 2 (page 2) | `Section17OtherPg2` | 0 |
| Clinical answers | Follow-up family physician, page 2 (page 2) | `Section18FamilyPhsicianPg2` | 0 |
| Clinical answers | Follow-up midwife, page 2 (page 2) | `Section18MidwifePg2` | 0 |
| Clinical answers | Follow-up pediatrician, page 2 (page 2) | `Section18PediatricianPg2` | 0 |
| Clinical answers | Follow-up other consultant, page 2 (page 2) | `Section18OtherConsultantPg2` | 0 |
| Clinical answers | Follow-up public health nurse, page 2 (page 2) | `Section18PublicHealthNursePg2` | 0 |
| Clinical answers | Follow-up ministry, page 2 (page 2) | `Section18MinistryforChildernPg2` | 0 |
| Clinical answers | Follow-up family physician date, page 2 (page 2) | `Section18FamilyPhsicianDatePg2` |  |
| Clinical answers | Follow-up midwife date, page 2 (page 2) | `Section18MidwifeDatePg2` |  |
| Clinical answers | Follow-up pediatrician date, page 2 (page 2) | `Section18PediatricianDatePg2` |  |
| Clinical answers | Follow-up other consultant date, page 2 (page 2) | `Section18OtherConsultantDatePg2` |  |
| Clinical answers | Follow-up public health nurse date, page 2 (page 2) | `Section18PublicHealthNurseDatePg2` |  |
| Clinical answers | Follow-up ministry date, page 2 (page 2) | `Section18MinistryforChildernDatePg2` |  |
| Clinical answers | Neonatal Death, page 2 (page 2) | `NeonatalDeathPg2` | 0 |
| Clinical answers | Autopsy Consented, page 2 (page 2) | `AutopsyConsentedPg2` | 0 |
| Clinical answers | Pg 2 form Date | `Pg2_formDate` |  |
