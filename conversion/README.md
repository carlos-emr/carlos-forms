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
| 4 | `python3 tools/originals.py` | What the original pages say: question before saving, checked dates and times, Synchronize link, lengths |
| 5 | `python3 tools/convert.py [layout …]` | The authoring directories. `open` counts what still has no counterpart |
| 6 | `node tools/samples.cjs; python3 tools/prove.py [layout …]` | Packs each form and checks references, questions, columns and left-over values of test records |
| 7 | `python3 tools/found.py [form …]` | The same beside what the form does. A person looks at every line with LOOK |
| 8 | `node tests/dates.mjs <browser runtime> [form …]` | Types the same five texts in every date of the original page and of the form |
| 9 | `node tools/compare.cjs --why [layout …]` | Compares position, size, font and colour of every control and cell, and the picture, with the previous renderer |
| 10 | `python3 tools/inventory.py` | `inventory.json` beside the forms: tables, columns and restrictions of their records in both provinces, for a site to review |
| 11 | `python3 tools/notes.py [form …]` | `review/changes.md` of each form: its corrections with their tests, and what is kept without a place on a page |
| 12 | `python3 tools/publish.py` | Copies what passes prove.py into `authoring/` |

Behaviour is tested beside the functions of the original pages: `node --test tests/<form>.test.js`. The tests need `runtime` and
`originalPages` of `local.json`. Tests of a form in another repository find the shared helpers with `FORM_TESTS=<this directory>/tests`.

The comparison with `compare.cjs` finds faults of the converter quickly. It is no proof of equality with the original pages: that is a separate
comparison with the original application.

## How to add behaviour to a form

What the old page script, the Java class or the workflow file did is written once, in a class of the form. `tools/births.py` is the example.

1. Make a new file in `tools/` with `@form('<id>')` above a class that extends `behaviour.Behaviour` or a class of another file. It is found by
   that line; no list has to be changed. Only one file may name a form, and it wins over `forms.py`, whose class it can extend.
2. In `rules(self, questions)` fill `self.derived`, `self.calculations`, `self.checks`, `self.dependencies`, `self.choices`, `self.commands`,
   `self.events`, `self.prefills` (by question), `self.operations`, `self.refresh` (chart refresh) and `self.lifecycle`. The entries are those
   of `behaviour.schema.json`. `questions` is the final list, `{id: question}`; a type or a length changed there is changed in the form.
3. `setup(self)` is for what the layout has to know; `special_<kind>(self, screen, node, paper, source)` answers an old button or display of that
   kind with a node; `originals(page, count)` names the original pages whose message files give the words of the other languages; `special_icon` is overridden for one calendar in the example. `storage(self, out)`, `registration(self, out)` and
   `after_layout(self, out)` have the last word on their file.
4. `overrides/<id>.json` has facts, not rules: `addresses` (original pages that open this form, with `page` and `view`), `names` (a readable name for a question), `stored` (kept columns), `dropped` (a question that is gone, with the
   reason), `constants` (a start value that `prove.py` takes for a value of a test record: `value` and, as `why`, its place in the original). `corrections/<id>.json` has changed words with their number (see `tools/corrections.py`).
5. A message names the question and the way out. A formula comes from the original page, with its number as a comment when it was corrected.
6. `python3 tools/convert.py <id> && python3 tools/prove.py <id>`, then `node scripts/native-form-browser/server.js forms/<id>` of CARLOS to use it.

## Pictures and paper forms

They are not in the authoring directories. `review/media.json` names the published file and its digest. To put them back for one form:

    python3 conversion/tools/media.py authoring/<form> <CARLOS checkout>

To make the packages of a whole repository, with every picture in its place, and compare each with the version that was tested:

    python3 conversion/tools/assemble.py <repository> <CARLOS checkout> <output directory>
    carlos-ctl forms install --grants <repository>/authoring/grants.json <output directory>/*

`authoring/grants.json` says what a site allows with this command: the tables, settings and addresses that each package asks for. Read it first.

## Rules

- The conversion keeps the behaviour, the wording and the formulas of the original page. A deviation has a number (`COR-nn`), a test and
  an entry in the change notes of its package.
- Everything that is open for a clinician or the owner is in `open-decisions.md`.
- Test records are made up. `prove.py` fails if a value of one of them is found anywhere in a package.
