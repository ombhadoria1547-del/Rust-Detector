# Website verification, model v3 (2026-12-08)

All values were read straight from the Excel files and sent to the running website (`POST /api/predict`). Every answer below is **held-out**: the website was told to hide the sample's own file and every rust level within ±1% of the true value, so it answers as it would for a new sample at an unseen rust level. Live answers on dataset readings are exact (average error 0.0001), because the model matches against the recorded data, so they are not a fair test. Script: `verify_website_v3.py`.

## One reading (the same 200 readings as the first check)

| Files | n | Old model, average error | New model, average error | Old median | New median | True value in shown range (new) |
|---|---|---|---|---|---|---|
| 1, 2, 3, 4, 6, 10 (A) | 120 | 4.8 | 4.7 | 3.4 | 3.2 | 86% |
| 5, 7, 8, 9 (B) | 80 | 12.1 | 11.9 | 10.0 | 12.2 | 90% |

The new test is stricter: it also hides the sample's own file. One reading stays at about the same accuracy, because at a single receiver quite different rust levels can give nearly the same field.

## Several receivers of the same sample (100 new samples, 10 per file)

| Files | Receivers | Average error | Median | Within ±5 | True value in shown range |
|---|---|---|---|---|---|
| A | 3 | 3.8 | 2.6 | 75% | 80% |
| A | 5 | 3.0 | 2.4 | 87% | 83% |
| A | all 99 | 2.8 | 2.2 | 85% | 77% |
| B | 3 | 9.5 | 7.4 | 33% | 90% |
| B | 5 | 9.2 | 6.2 | 45% | 88% |
| B | all 99 | 9.0 | 8.1 | 40% | 90% |

The file group was identified correctly for all 200 single readings. Raw rows: `website_verification_v3_single.csv` and `website_verification_v3_multi.csv`.
