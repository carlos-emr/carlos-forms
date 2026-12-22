# Native form definitions for CARLOS

**For review and for test sites with invented records only.** Nothing here has had a clinical review, and no form has been proved equal to the
original page. This repository contains no eForms, no records of patients and no credentials.

## What is where

| Directory | Content |
|---|---|
| [`authoring/`](authoring/) | **The forms in the declarative format of CARLOS (specification v1).** 56 directories, one for each form, each with readable JSON files. This is what the present engine installs. [`authoring/README.md`](authoring/README.md) lists them |
| `conversion/` | The tools that wrote `authoring/`, their tests beside the functions of the original pages, the corrections with their numbers and `open-decisions.md`. A person who only installs forms needs one program of it, `assemble.py`; a person who corrects a form changes its rules here, because the next run writes `authoring/` anew |
| All other directories | Packages of the first native form engine, releases 1.2.x and 2.x. The present engine does not install them. They stay unchanged as the source of the conversion; [FIRST-ENGINE.md](FIRST-ENGINE.md) describes them |

The five editions of the Rourke Baby Record are in their own repository, because their content has its own terms.

## Build and install

The directories in `authoring/` hold no pictures and no paper forms. One command fetches these from this repository and from a checkout of CARLOS,
checks every digest and packs the forms (55 packages):

    python3 conversion/tools/assemble.py . <CARLOS checkout> <empty output directory>

Then, on a test site:

    carlos-ctl forms install --grants authoring/grants.json <output directory>/*

`grants.json` names each package with the digest of its manifest, and what a site has to allow for it: tables, settings and parts of the chart.
`authoring/inventory.json` lists the same for a person who decides about it. A package that differs from the digest is refused.

## What has been tested, and what has not

Tested, with invented records:

- The engine check of CARLOS accepts every package in `grants.json`: questions, expressions, columns of Ontario and British Columbia, paper forms.
- The rules of each form (initial values, calculations, questions before saving, old addresses) beside the functions of the original pages.
- Each correction of an original has a number and a test: `authoring/<form>/review/changes.md`.

**Not** tested or not finished:

- The comparison with the original application is not finished for any form. This is the proof that counts.
- No clinician has reviewed a form. Open questions are in [`conversion/open-decisions.md`](conversion/open-decisions.md).
- No package has been used with real records or in a real clinic.
- `rh-immune-globulin` is complete except for its window "Add Injection". It is not in `grants.json` and is therefore not installed.

## Known faults of this publication

The answers in the records are right. The prints named here must not be used. All of this is corrected in the next publication.

- `bc-ar-2012`: on the second and third page the urine results of all visits are printed over the small letters P and G, so that a "-ve" can be
  read as "ve".
- `bc-ar-2020`: on the first page a long list of allergies is printed into the list of medications, and a long list of medications over the tick
  box beside it.
- `bpmh`: three pairs of questions that no page and no paper shows have the same name for allergies and for medicines (ATC code, position in the
  list, number of the patient), so that an export does not tell them apart by their name. No print is concerned.

No other form of this repository prints a recorded answer under a name that does not say which answer it is.

## Rights

Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.

SPDX-License-Identifier: AGPL-3.0-only

The [GNU Affero General Public License, version 3 only](LICENSE) applies to original CARLOS contributions to the form definitions, the tools and
the documentation. Inherited software and third-party clinical content retain their own terms: there is no blanket licence for the clinical
content. Each form has its own `LICENSE.md`. Confirm the conditions of use of each clinical instrument.
