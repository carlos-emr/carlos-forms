# ALPHA: what is different from the original page

Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.

## Corrections

| Number | Kind | Correction | Records saved before | Tested in |
|---|---|---|---|---|
| COR-43 | storage | Show stored text in every one-line box as text, with all characters (" ' < > & ; % and accents). Saving without a change writes the same characters. | Not changed. Text that is still in the record becomes visible again; text that was already cut off may still be in an earlier saved version. | `every-form.test.js` |
| COR-66 | caption | New visits only: first prompt of the section with msgFatherViolence and msgParentsViolence becomes “What was your parents' relationship like?”; caption of prenatalEdu becomes “Prenatal education services”. The partner question and the heading “Prenatal education (refusal or quit) (CA)” higher up stay. Visits saved before keep both old captions, also when they are edited. If old captions cannot be kept, do not make this correction and report it. | Not changed. A saved visit keeps showing the captions it was answered under, because an answer may be about the partner and a tick may mean a refusal. | `alpha.test.js` |
| COR-89 | behaviour | A one-line box takes only as many characters as its column holds, or the page says that the text does not fit; nothing is cut without a word | Not changed. | `every-form.test.js` |
| COR-96 | caption | New visits in French, Spanish and Polish only. The question under the couple's relationship and the heading of the risk “Prenatal education” take the words of CARLOS' own print page, oscarResources_<lang>.properties: provider.formALPHAprint.coupleRelationship.q1 (fr 2604, es 3066, pl 2605) and provider.formALPHAprint.prenatalEducation (fr 2609, es 3071, pl 2610). English, Portuguese and the two places of COR-66 are not touched. | Not changed. A saved visit keeps its captions. | `alpha.test.js` |

Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.

## Kept without a place on a page

Nothing.
