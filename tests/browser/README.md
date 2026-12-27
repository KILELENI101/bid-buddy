# Browser regression checks

Run with Python Playwright, using the provided environment's publishable connection variables.

`deal-checks.py <app-url> <label>` expects two temporary `QA-ISOLATED test deal A/B` offers in category `qa-isolated-test`. It exercises clicks and votes **only** on those test deals. Remove the two test offers after running. Do not point it at ordinary merchant deals.

`load-retry-check.py` exercises the local preview's loading, failure and retry states by intercepting public offers reads. It makes no writes.
