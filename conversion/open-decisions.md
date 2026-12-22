# Open decisions and listed corrections of the converted forms

The conversion keeps the behaviour of the original form unless the item is a listed correction (COR-nn, kept by the coordinator in
`docs/native-forms/corrections-for-review.md`). Everything below is a question for the owner or for a clinician.

## Listed corrections

COR-03 is not built yet. The others are, but their own tests are still to be written.

| Item | Form, fields | What the package does | Saved data |
|---|---|---|---|
| COR-03 | chf `bb1` `bb2` `bb3` | The choice reads and saves "Carvedilol 6.25mg bid", target dose = no | "Carvedilol 6.125mg bid" stays and is shown exactly as saved. It is never offered and never converted |
| COR-01 | lab-req, lab-req-2007 | Ordering name, number and specialty come from one person (operation of the engine) | Unchanged |
| COR-02 | lab-req, lab-req-2007, lab-req-2010 | The ordering practitioner is looked up for a new order only | A saved order keeps its name and number |
| COR-04 | self-efficacy, self-management: scales with several questions | The mean divides by the number of answers given. Above the allowed number of missing answers it stays blank | A saved score is not calculated again until one of its answers changes |
| COR-05 | annual, annual-v2, mmse, perimenopausal: age | Counts real days, also across a leap year | Unchanged |

## Questions

| Item | Form, fields | Question | Kept until decided |
|---|---|---|---|
| Q-02 | chf `eGFR1` `eGFR2` `eGFR3` | Which equation: factor 186 or 175, limit at 90, ages 18 to 85 | 186, 90, 18 to 85. The age (difference of calendar years) is a derived value of its own, `egfrAge` |
| | chf | Visit names and three challenge aliases against imported rows | Names of the current package |
