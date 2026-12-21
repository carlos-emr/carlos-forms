# Native form definitions for CARLOS

**Review packages only.** These directories are a migration inventory and a set of testable layouts. Clinical parity has yet to be established. Do not use this repository as a production installation or retire existing form code on the basis of a passing schema check.

This repository contains data for native CARLOS forms. It contains no eForms, executable templates, user records or deployment credentials.

## Rights and identity

Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.

SPDX-License-Identifier: AGPL-3.0-only

[CARLOS form definitions and source](https://github.com/carlos-emr/carlos-forms)

The [GNU Affero General Public License, version 3 only](LICENSE) applies to
original CARLOS contributions to the form definitions and documentation.
Inherited software and third-party clinical content retain their own terms.

Each directory carries its own source and rights notice. Retain inherited software attribution and confirm the conditions of use for each clinical instrument. There is no blanket licence for the clinical content. The generic CARLOS renderer is separately licensed. [Rourke editions](https://github.com/carlos-emr/carlos-forms-rourke) are maintained independently.

Each destination gets one directory. Lab presets remain under their existing launch destinations. The original OSCAR 19 Walk assessment is retained as a source-specific historical reference. Keep chart entry names, stored IDs and local visibility settings when selecting any package.

## Study instructions and registration prompts

CARLOS uses the OSCAR 19 Stable 2026 instructions for new 2 Minute Walk,
HOME FAST and Risk Assessment records in 1.2.2. The Walk instructions
distinguish chair stands and arm use. HOME FAST includes the night lighting
criteria. Risk Assessment restores the 12-month recall period.

Keep each previous package available. A marked visit uses its recorded
edition, including earlier Risk Assessment visits that asked about one
month. The unmarked variants describe the saved observation without
assuming a time period, test technique or environmental condition.
Dates and answers alone cannot establish which question was asked.

Internet Access 1.2.2 restores the punctuation before the location box.
MMSE 1.2.1 restores the separate instructions to name and then repeat the
three objects. The saved fields, response values and sequence are unchanged.

## BC Newborn 1.2.3 and BC Newborn 2008 1.2.5

The 2008 form follows OSCAR 19 Stable 2026 build 5040 and the printed
2008 edition. Its Apgar heart rate captions read “< 100” and “≥ 100”.
“Resp. Effort” follows the printed wording. Score 1 for respiratory effort
reads “Weak Cry Hypoventilation” and score 2 for response to stimulus reads
“Active Withdrawal”. Section 3 reads “Transition to One Hour of Age”.
The time prompt reads “Time to HR ≥100”. The first two signatures are
labelled RM/RN and the third remains MD.

The earlier edition follows its own printed wording for “MEC. BELOW CORDS”.
It retains “ABOVE 100” and “TIME TO HR > 100”.

Keep each earlier package intact for records linked to its manifest.
Records without a recorded version use the current labels. Those labels
cannot establish the wording seen by the original author. Preserve the
recorded scores, times, signatures and all other answers as entered.

## BC Newborn 1.2.2 and BC Newborn 2008 1.2.4

Both editions distinguish gestational age by examination from the
age recorded in the antenatal history. The original edition corrects the
spelling of “describe” and “umbilical”. The 2008 edition restores the section
number for Routine Procedures. All 972 field identifiers and their storage
bindings are unchanged. Keep each earlier package intact for records that
refer to its manifest.

## BC Newborn 2008 transfer note in 1.2.3

Page 1 shows “if applicable” in one pair of parentheses. This English
caption correction leaves all 516 fields and their stored answers intact.
Keep versions 1.2.0, 1.2.1 and 1.2.2 available for earlier records.

## BC Newborn 2008 wording in 1.2.2

Page 2 now labels the Public Health Nurse referral consistently with page 3
and the printed 2008 form. The two pages keep separate answers. The original
edition still says Community Health Nurse. The 2008 field names, stored
values, options and page order are unchanged. Keep complete copies of 1.2.0
and 1.2.1 for records bound to those releases.

## BC Newborn wording in 1.2.1

Both editions keep item 12 in the physical examination. The other sections
use unnumbered labels for “Other” and “Other hospital”. The original edition
no longer repeats the endings of three examination labels. The 2008 edition
shows the stillbirths note once. Field names, saved values, options and the
page order are unchanged. Keep both 1.2.0 packages available for records
that carry those manifest digests.

## Wording corrections in 1.2.2

Question 5 of the patient form asks about emotional problems on new records.
Older CARLOS screens sometimes repeated the physical health question. OSCAR
19 Stable 2026 asked about emotional problems. When the original version
cannot be established, use the `unmarked` history layout. It explains
both possibilities without changing an answer. A record tied to an earlier
release still needs that exact release. The caregiver introduction also
restores the word “well” where a styling change had inserted CSS class names.
The caregiver form corrects spelling in its headings and response labels.
The CES-D instructions remove a repeated phrase. The response codes and
storage mappings are unchanged.

## CARLOS specification v1

Every current FHIR R4 Questionnaire, including each alternate layout, declares
`https://carlos-emr.github.io/native-forms/StructureDefinition/native-questionnaire|1.0.0`
as its sole `meta.profile` entry. The server supports this exact profile.
`Questionnaire.version` identifies the individual package release and matches
`manifest.json`. A package release of 2.x still uses specification v1.

This release changes metadata only. Preserve the previous complete package
and its trusted manifest digest for earlier visits. Never add a profile
to an archived resource in place. Retain each original ledger reference.

## Package contract

- `assets/questionnaire.json` is the draft FHIR R4 Questionnaire. Its items and mandatory CARLOS layout extension define the screen together. Separate `questionnaire-*.json` files preserve alternate layouts. An unsupported rendering-critical extension prevents data entry. These files contain no patient answers.
- `assets/geometry.json` in [bc-ar-2020](bc-ar-2020/assets/geometry.json) describes the six antenatal pages and their grouped page links. Its widgets and positions are embedded in the required Questionnaire layout. Each input key refers to one FHIR `linkId`. CARLOS supplies the components and clinical actions.
- `assets/capabilities.json` declares required features, review scenarios and known gaps. A candidate still needs independent CARLOS verification, installation policy and clinical review.
- `form.json` is the schema 2 compatibility projection of the Questionnaire. The new loader rebuilds it and checks for drift before rendering. Some layouts support review and exit only. A declared action describes the source behaviour. It cannot authorize a write.
- `assets/routes.json` records historical launch names, aliases, menu values and flags. These are lookup evidence. The CARLOS application resolves routes and enforces permissions.
- `assets/storage.json` inventories candidate column and relation mappings for five database profiles. A null variant indicates an absent table. An inventory cannot authorize SQL or prove import safety.
- `assets/workflow.json` records source-specific behaviours, dependencies or alternate presentations. `assets/qualification.json` lists outstanding evidence and the results of synthetic source GET requests. A successful GET only proves that the request returned a page. A zero count of named controls or an error requires review.
- `manifest.json` identifies the edition and release and binds all payload files by SHA-256. Verify the trusted repository revision independently. Stage only the selected package directories outside the web root. Keep a tested copy of every historical release.

## Test catalogue

The [CARLOS qualification catalogue](https://github.com/carlos-emr/carlos/blob/feature/native-forms-2026.08/docs/native-forms/qualification-catalog.json) contains 56 workflows from this repository. Review definitions outside the catalogue cannot access clinical records. Keep approved earlier releases in the archive for any records that reference them.

- Explicit FHIR R4 item identifiers bind the screen to native storage. The required layout attachment includes the geometry, display data and rules for each release. All current Questionnaires declare semantic versioning and scope each local choice code to one item.
- CARLOS owns all controllers, calculations and report services. A package cannot install scripts or supply an endpoint or query.
- An installed package remains subject to the rights for its clinical content. A release in this catalogue is available for synthetic qualification only.

| Directory | Release | Screens | Bindings |
|---|---|---:|---:|
| [2minwalk](2minwalk/) | 1.2.3 | 1 | 16 |
| [internet-access](internet-access/) | 1.2.3 | 1 | 12 |
| [treatment-preference](treatment-preference/) | 1.2.2 | 1 | 3 |
| [falls-history](falls-history/) | 1.2.2 | 1 | 11 |
| [bc-ar-2020](bc-ar-2020/) | 0.5.1 | 6 | 1144 |
| [risk-assessment](risk-assessment/) | 1.2.3 | 1 | 27 |
| [satisfaction-scale](satisfaction-scale/) | 1.2.2 | 3 | 27 |
| [home-fast](home-fast/) | 1.2.3 | 5 | 63 |
| [sf36](sf36/) | 1.2.3 | 6 | 204 |
| [caregiver-sf36](caregiver-sf36/) | 1.2.3 | 6 | 204 |
| [cesd](cesd/) | 1.2.3 | 2 | 81 |
| [caregiver](caregiver/) | 1.2.2 | 3 | 47 |
| [cost-questionnaire](cost-questionnaire/) | 1.2.2 | 3 | 59 |
| [fdi-disability](fdi-disability/) | 1.2.2 | 6 | 160 |
| [fdi-function](fdi-function/) | 1.2.2 | 9 | 200 |
| [grip-strength](grip-strength/) | 1.2.2 | 1 | 8 |
| [intake-information](intake-information/) | 1.2.2 | 5 | 150 |
| [self-efficacy](self-efficacy/) | 1.2.2 | 8 | 43 |
| [self-management](self-management/) | 1.2.2 | 6 | 49 |
| [mental-health-form1](mental-health-form1/) | 1.2.2 | 1 | 34 |
| [mental-health-form14](mental-health-form14/) | 1.2.2 | 1 | 8 |
| [mental-health-form42](mental-health-form42/) | 1.2.2 | 1 | 28 |
| [counseling](counseling/) | 1.2.2 | 1 | 8 |
| [position-hazard](position-hazard/) | 1.2.2 | 1 | 91 |
| [self-assessment](self-assessment/) | 1.2.1 | 1 | 93 |
| [alpha](alpha/) | 1.2.1 | 1 | 42 |
| [immunallergies](immunallergies/) | 1.2.1 | 1 | 18 |
| [mmse](mmse/) | 1.2.2 | 1 | 21 |
| [perimenopausal](perimenopausal/) | 1.2.1 | 1 | 208 |
| [adfv2](adfv2/) | 1.2.1 | 1 | 62 |
| [chart-checklist](chart-checklist/) | 1.2.1 | 1 | 325 |
| [letterhead](letterhead/) | 1.2.2 | 1 | 13 |
| [bc-labourbirth](bc-labourbirth/) | 1.2.1 | 1 | 205 |
| [bc-birth-sum-2008](bc-birth-sum-2008/) | 1.2.1 | 1 | 213 |
| [bc-newborn](bc-newborn/) | 1.2.4 | 3 | 456 |
| [bc-newborn-2008](bc-newborn-2008/) | 1.2.6 | 3 | 516 |
| [pall-care](pall-care/) | 1.2.2 | 1 | 89 |
| [bc-inr](bc-inr/) | 1.2.1 | 1 | 157 |
| [mental-health](mental-health/) | 1.2.1 | 3 | 81 |
| [annual](annual/) | 1.2.1 | 2 | 184 |
| [annual-v2](annual-v2/) | 1.2.1 | 2 | 367 |
| [lab-req](lab-req/) | 0.3.1 | 1 | 48 |
| [lab-req-2007](lab-req-2007/) | 0.3.1 | 1 | 94 |
| [lab-req-2010](lab-req-2010/) | 0.3.1 | 1 | 96 |
| [growth-charts](growth-charts/) | 1.2.1 | 1 | 256 |
| [growth-0-36m](growth-0-36m/) | 1.2.1 | 1 | 126 |
| [health-passport](health-passport/) | 1.2.1 | 2 | 259 |
| [invoice](invoice/) | 1.2.1 | 1 | 16 |
| [chf](chf/) | 0.3.1 | 1 | 181 |
| [bc-ar](bc-ar/) | 1.2.1 | 3 | 844 |
| [bc-ar-2007](bc-ar-2007/) | 1.2.1 | 3 | 930 |
| [bc-ar-2012](bc-ar-2012/) | 1.2.1 | 3 | 959 |
| [bpmh](bpmh/) | 1.2.1 | 1 | 5 |
| [vascular-tracker](vascular-tracker/) | 1.2.1 | 1 | 122 |
| [rh-immune-globulin](rh-immune-globulin/) | 1.2.1 | 3 | 96 |
| [bc-wcb](bc-wcb/) | 1.2.1 | 1 | 59 |

## Directory index

Counts refer to the primary configured layout. Multiple appearances, alternative historical layouts, hidden protocol fields and dynamically generated content can make the live control count different.

| Chart name | Directory | Pages | Layout bindings | Legacy table |
|---|---|---:|---:|---|
| 2 Minute Walk | [2minwalk](2minwalk/) | 1 | 16 | `form2MinWalk` |
| ADFv2 | [adfv2](adfv2/) | 1 | 62 | `formAdfV2` |
| ALPHA | [alpha](alpha/) | 1 | 42 | `formAlpha` |
| Annual | [annual](annual/) | 2 | 184 | `formAnnual` |
| Annual V2 | [annual-v2](annual-v2/) | 2 | 367 | `formAnnualV2` |
| BC-AR | [bc-ar](bc-ar/) | 3 | 844 | `formBCAR` |
| BC-AR 2007 | [bc-ar-2007](bc-ar-2007/) | 3 | 930 | `formBCAR2007` |
| BC-AR 2012 | [bc-ar-2012](bc-ar-2012/) | 3 | 959 | `formBCAR2012` |
| BC-AR 2020 | [bc-ar-2020](bc-ar-2020/) | 6 | 1144 | `formBCAR2020` |
| BC Birth Sum 2008 | [bc-birth-sum-2008](bc-birth-sum-2008/) | 1 | 213 | `formBCBirthSumMo2008` |
| BC-INR | [bc-inr](bc-inr/) | 1 | 157 | `formBCINR` |
| BC-LabourBirth | [bc-labourbirth](bc-labourbirth/) | 1 | 205 | `formBCBirthSumMo` |
| BC-NewBorn | [bc-newborn](bc-newborn/) | 3 | 456 | `formBCNewBorn` |
| BC-NewBorn 2008 | [bc-newborn-2008](bc-newborn-2008/) | 3 | 516 | `formBCNewBorn2008` |
| BC-WCB | [bc-wcb](bc-wcb/) | 1 | 59 | `wcb` |
| BPMH | [bpmh](bpmh/) | 1 | 5 | `formBPMH` |
| Caregiver | [caregiver](caregiver/) | 3 | 47 | `formCaregiver` |
| Caregiver - SF36 | [caregiver-sf36](caregiver-sf36/) | 6 | 204 | `formSF36Caregiver` |
| CESD | [cesd](cesd/) | 2 | 81 | `formCESD` |
| Chart Checklist | [chart-checklist](chart-checklist/) | 1 | 325 | `formBCClientChartChecklist` |
| CHF | [chf](chf/) | 1 | 181 | `formchf` |
| Cost Questionnaire | [cost-questionnaire](cost-questionnaire/) | 3 | 59 | `formCostQuestionnaire` |
| Counseling | [counseling](counseling/) | 1 | 8 | `formCounseling` |
| Falls History | [falls-history](falls-history/) | 1 | 11 | `formFalls` |
| FDI Disability | [fdi-disability](fdi-disability/) | 6 | 160 | `formLateLifeFDIDisability` |
| FDI Function | [fdi-function](fdi-function/) | 9 | 200 | `formLateLifeFDIFunction` |
| Grip Strength | [grip-strength](grip-strength/) | 1 | 8 | `formGripStrength` |
| Growth 0-36m | [growth-0-36m](growth-0-36m/) | 1 | 126 | `formGrowth0_36` |
| Growth Charts | [growth-charts](growth-charts/) | 1 | 256 | `formGrowthChart` |
| Health Passport | [health-passport](health-passport/) | 2 | 259 | `formBCHP` |
| HOME FAST | [home-fast](home-fast/) | 5 | 63 | `formHomeFalls` |
| ImmunAllergies | [immunallergies](immunallergies/) | 1 | 18 | `formImmunAllergy` |
| Intake Information | [intake-information](intake-information/) | 5 | 150 | `formIntakeInfo` |
| Internet Access | [internet-access](internet-access/) | 1 | 12 | `formInternetAccess` |
| Invoice | [invoice](invoice/) | 1 | 16 | `formInvoice` |
| Lab Req | [lab-req](lab-req/) | 1 | 48 | `formLabReq` |
| Lab Req 2007 | [lab-req-2007](lab-req-2007/) | 1 | 94 | `formLabReq07` |
| Lab Req 2010 | [lab-req-2010](lab-req-2010/) | 1 | 96 | `formLabReq10` |
| Letterhead | [letterhead](letterhead/) | 1 | 12 | `formConsult` |
| Mental Health | [mental-health](mental-health/) | 3 | 81 | `formMentalHealth` |
| Mental Health Form1 | [mental-health-form1](mental-health-form1/) | 1 | 34 | `formMentalHealthForm1` |
| Mental Health Form14 | [mental-health-form14](mental-health-form14/) | 1 | 8 | `formMentalHealthForm14` |
| Mental Health Form42 | [mental-health-form42](mental-health-form42/) | 1 | 28 | `formMentalHealthForm42` |
| MMSE | [mmse](mmse/) | 1 | 21 | `formMMSE` |
| Pall. Care | [pall-care](pall-care/) | 1 | 89 | `formPalliativeCare` |
| PeriMenopausal | [perimenopausal](perimenopausal/) | 1 | 208 | `formPeriMenopausal` |
| Position Hazard | [position-hazard](position-hazard/) | 1 | 91 | `formPositionHazard` |
| Rh Immune Globulin | [rh-immune-globulin](rh-immune-globulin/) | 3 | 96 | `formRhImmuneGlobulin` |
| Risk Assessment | [risk-assessment](risk-assessment/) | 1 | 27 | `formSelfAdministered` |
| Satisfaction Scale | [satisfaction-scale](satisfaction-scale/) | 3 | 27 | `formSatisfactionScale` |
| Self Assessment | [self-assessment](self-assessment/) | 1 | 93 | `formSelfAssessment` |
| Self Efficacy | [self-efficacy](self-efficacy/) | 8 | 43 | `formSelfEfficacy` |
| Self Management | [self-management](self-management/) | 6 | 49 | `formSelfManagement` |
| SF36 | [sf36](sf36/) | 6 | 204 | `formSF36` |
| Treatment Preference | [treatment-preference](treatment-preference/) | 1 | 3 | `formTreatmentPref` |
| Vascular Tracker | [vascular-tracker](vascular-tracker/) | 1 | 122 | `formVTForm` |
