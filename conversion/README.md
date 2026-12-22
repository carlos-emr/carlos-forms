# Conversion of the native forms to the declarative format

These tools read a published package, the previous renderer and the previous Java classes, and write an authoring directory: `form.json`
(questions), `layout.json`, `behaviour.json`, `registration.json`, `storage.json`, `reports.json` where a paper form exists, `locale/`,
`LICENSE.md` and `review/`. Nothing is copied by hand, so a correction of the tools reaches every form.

The specification and the packer (`scripts/native-forms/pack.py`) are part of CARLOS. The packages that are installed today stay in the
directories of this repository above `authoring/`. They are not changed by these tools.

## Set-up

Copy `local.example.json` to `local.json` and enter the paths of this machine. `local.json` and `build/` are not published. The table
and column lists in `build/contract_on*.tsv` and `build/contract_bc*.tsv` are exports of `information_schema` and of `encounterForm`
from an empty Ontario and an empty British Columbia database. Paper forms come from the report tools as `reports/<form>/`.

## Steps

| Step | Command | Result |
|---|---|---|
| 1 | `python3 tools/jobs.py` | List of all layouts, alternates included |
| 2 | `tools/java/run.sh <package>.DumpLabels`, `tools/java/run.sh <package>.DumpRows build/rows.json` | Words, initial values and column names that only Java knew |
| 3 | `node tools/capture.cjs` | Every page as the previous renderer builds it, for screen and paper |
| 4 | `python3 tools/convert.py [layout …]` | The authoring directories. `open` counts what still has no counterpart |
| 5 | `node tools/samples.cjs; python3 tools/prove.py [layout …]` | Packs each form and checks references, questions, columns and left-over values of test records |
| 6 | `node tools/compare.cjs --why [layout …]` | Compares position, size, font and colour of every control and cell, and the picture, with the previous renderer |
| 7 | `python3 tools/publish.py` | Copies what passes step 5 into `authoring/` |

The comparison in step 6 finds faults of the converter quickly. It is no proof of equality with the original pages: that is a separate
comparison with the original application.

## Pictures and paper forms

They are not in the authoring directories. `review/media.json` names the published file and its digest. Before a form is packed:

    python3 conversion/tools/media.py authoring/<form> <CARLOS checkout>

## Rules

- The conversion keeps the behaviour, the wording and the formulas of the original page. A deviation has a number (`COR-nn`), a test and
  an entry in the change notes of its package.
- Everything that is open for a clinician or the owner is in `open-decisions.md`.
- Test records are made up. `prove.py` fails if a value of one of them is found anywhere in a package.
