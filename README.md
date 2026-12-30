# Native form definitions for CARLOS

**For review and for test sites with invented records only.** Nothing here has had a clinical review, and no form has been proved equal to the
original page. This repository contains no eForms, no records of patients and no credentials.

## What is where

| Directory | Content |
|---|---|
| [`authoring/`](authoring/) | **The forms in the declarative format of CARLOS (specification v1).** 56 directories, one for each form, each with readable JSON files. This is what the present engine installs. [`authoring/README.md`](authoring/README.md) lists them |
| `conversion/` | The tools that wrote `authoring/`, their tests beside the functions of the original pages, the corrections with their numbers and `open-decisions.md`. Use `tools/assemble.py` and its helper `tools/media.py` to build releases. Edit the conversion rules here before regenerating `authoring/` |
| All other directories | Packages of the first native form engine, releases 1.2.x and 2.x. The present engine does not install them. They stay unchanged as the source of the conversion; [FIRST-ENGINE.md](FIRST-ENGINE.md) describes them |

The five editions of the Rourke Baby Record are in their own repository, because their content has its own terms.

## Build and install

The 2 Minute Walk Test and ALPHA use version 3.0.2 to keep prompts, answers and footers together on paper.
BC-AR 2007 uses version 3.0.2 to keep the alternate phone caption clear of the first number on all three record pages.
The remaining forms use version 3.0.1. Each ZIP declares the `carlos-modular` reader (version 1.0.0) and includes its FHIR R4 Questionnaire, layout, clinical rules,
translations, storage mappings, print definitions, referenced images and PDFs, and licence notices as applicable. The manifest lists every
payload file and its SHA-256. A digest detects changed bytes. It does not establish who supplied a form or whether you may distribute it.

Use Python 3.10+ and the standalone native form toolkit. Set `TOOLKIT` to the extracted directory containing
`scripts/native-forms/pack.py`.
Build from the repository root. Only `authoring/`, the assembly tools and the toolkit are needed.

The images and PDFs of a form are in `authoring/<id>/media/` and travel inside its ZIP. CARLOS does not supply them: an image that
belongs to a form is not part of the application. Each file matches the SHA-256 in `authoring/<id>/review/media.json`. These files keep
the terms in the form's `LICENSE.md`. Read it before you use or distribute them or a package that contains them.

Set `OUT` to a new or empty private directory. To build one form, check it and preview installation on a test site, run

```sh
python3 conversion/tools/assemble.py . "$TOOLKIT" "$OUT" growth-charts
python3 "$TOOLKIT/scripts/native-forms/pack.py" check "$OUT"/*.zip
carlos-ctl forms install --dry-run "$OUT"/*.zip
```

Omit the form id to build all 56 forms. Forms without media need only their authoring files.
Use `--sources DIR` to take the files from `DIR/<id>/media/` instead. An explicit source has no fallback.
Missing or unusable required files stop the build before any ZIP is published. Use `--verify-sources` to reproduce the reviewed art
and reject a difference from the historical media list. New forms can be built without that list or any prior grant.

Review the site inventory and permissions in the installation plan. Use `carlos-ctl forms install` with the selected ZIPs and the
permissions the site approves. For bulk review only, adding `--review-grants` during assembly compares the requested permissions with
`authoring/grants-3.0.0.json` and writes `$OUT/grants-for-review.json` if they match. Inspect the contents and the actual packages before
using this proposal with `--grants`. It grants nothing on its own. Keep the original packages installed for historical records.
Never overwrite an existing release with different content.

## What has been tested, and what has not

Tested, with invented records:

- The 3.0.1 packaging check compared the Questionnaires, companion files, licences and images against the 3.0.0 test packages. Only manifest metadata and Questionnaire versions changed.
- The rules of each form (initial values, calculations, questions before saving, old addresses) beside the functions of the original pages.
- Each correction of an original has a number and a test: `authoring/<form>/review/changes.md`.

**Not** tested or not finished:

- The comparison with the original application is not finished for any form. This is the proof that counts.
- No clinician has reviewed a form. Open questions are in [`conversion/open-decisions.md`](conversion/open-decisions.md).
- No package has been used with real records or in a real clinic.

No form of this repository prints a recorded answer under a name that does not say which answer it is.

## Rights

Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.

SPDX-License-Identifier: AGPL-3.0-only

The [GNU Affero General Public License, version 3 only](LICENSE) applies to original CARLOS contributions to the form definitions, the tools and
the documentation. Inherited software and third-party clinical content retain their own terms: there is no blanket licence for the clinical
content. Each form has its own `LICENSE.md`. Confirm the conditions of use of each clinical instrument.
