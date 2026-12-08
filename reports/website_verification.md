# Website verification against the Excel files (2026-12-08)

**Method.** 200 readings were read directly from the Excel files with openpyxl: 20 random (rust column, angle row) picks from each of the 10 file pairs. Each reading was sent to the running website (`POST /api/predict` on localhost:5000) and to the offline `predict.py`. Each was also looked up in the held-out cross-validation predictions: those come from a model that never saw that 2%-wide rust band, so they show how the site behaves on a new sample. Script: `verify_website.py`. Raw results: `website_verification.csv`.

**Website and offline model agree exactly** (largest difference 0.000 points). The site matched the right file group on 200/200 readings and raised no false "unusual reading" warnings.

Errors are in rust % points.

| Readings | n | Live site: average error | Live: median | Live: within ±10 | Live: true value in shown range | Held-out: average error | Held-out: median | Held-out: within ±10 | Held-out: in range |
|---|---|---|---|---|---|---|---|---|---|
| All | 200 | 7.1 | 5.1 | 76% | 85% | 7.7 | 5.5 | 73% | 80% |
| Files 1,2,3,4,6,10 (group A) | 120 | 4.4 | 3.1 | 92% | 83% | 4.8 | 3.4 | 88% | 79% |
| Files 5,7,8,9 (group B) | 80 | 11.3 | 9.5 | 51% | 88% | 12.1 | 10.0 | 50% | 80% |

The full cross-validation over all 989,010 readings gave average errors of 5.4 (group A) and 13.1 (group B), so this sample agrees with the validated figures.

**Worst held-out cases** (true → held-out estimate): file 5, 14.9% → 50.8%; file 2, 47.2% → 11.3%; file 5, 73.3% → 38.7%; file 7, 31.3% → 58.3%. Six of the eight worst are group B files, where rust changes the field by only about 2%.
