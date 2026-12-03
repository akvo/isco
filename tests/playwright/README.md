# Playwright E2E Verification Suite

Automated End-to-End (E2E) verification for `/dashboard` across all active member organisations (see [Feature 012 Spec](../../docs/features/012_playwright_org_e2e_verification_spec.md)).

## 1. Prerequisites & First-Time Setup

1. Build the Dockerized Playwright image (includes Chromium and `@playwright/test`):
   ```bash
   ./dc.sh build playwright
   ```
2. Create your gitignored env file from the template:
   ```bash
   cp tests/playwright/.env.e2e.example tests/playwright/.env.e2e
   ```
3. Fill in `E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD` for a `secretariat_admin` account in `tests/playwright/.env.e2e`.

## 2. Running Locally (Against `./dc.sh`)

1. Start the local stack:
   ```bash
   ./dc.sh up -d
   ```
2. Run the full Playwright suite:
   ```bash
   ./dc.sh run --rm playwright
   ```
   By default, `PLAYWRIGHT_BASE_URL` points to `http://localhost:3000` inside the shared `mainnetwork` container network.

## 3. Running Against Temporary Staging (From Local)

Run the container from your local machine targeting the staging HTTPS URL:

```bash
PLAYWRIGHT_BASE_URL=https://<staging-url> ./dc.sh run --rm playwright
```

*(You can also override `E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD` inline if staging uses different credentials.)*

## 4. Useful Flags & Viewing Reports

- **List discovered tests:**
  ```bash
  ./dc.sh run --rm playwright --list
  ```
- **Run a single test or filter by name:**
  ```bash
  ./dc.sh run --rm playwright -g "verifies /dashboard"
  ```
- **HTML Report & Failure Traces:**
  - Reports are generated at `playwright-report/index.html` (gitignored). Open it directly in your browser after a run.
  - Failure screenshots and traces are saved in `test-results/` (gitignored).
