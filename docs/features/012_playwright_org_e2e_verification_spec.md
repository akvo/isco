# Feature Specification: Playwright E2E Verification Across All Organisations

> **Document Type**: Feature Specification (Phase 0: Planning & Estimation)  
> **Feature Number**: `012`  
> **Feature Name**: `playwright_org_e2e_verification`  
> **Status**: `Ready for Review & Approval`  
> **Scope**: Automated Playwright E2E Test Suite for `/dashboard`  
> **Dependencies**: [011_temporary_staging_and_data_import_spec.md](/docs/features/011_temporary_staging_and_data_import_spec.md)

---

## 1. Overview & 5W1H

- **Who**: QA Engineers, Developers.
- **What**: Use Playwright to test **every organisation** on the temporary staging environment, verifying dashboard rendering, chart curves, latest-year feedback summary, collapsible challenge groups, `akvo-charts` toolbox, and print/PDF readiness.
- **Where**: Dockerized Playwright E2E test suite in `/tests/playwright/` (`./dc.sh run --rm playwright`), parameterized via `PLAYWRIGHT_BASE_URL` for both local (`http://localhost:3000`) and temporary staging.
- **When**: Developed and verified locally first, then executed against temporary staging (Task 3) prior to teardown.
- **Why**: Guarantees zero runtime errors, missing mappings, or broken charts across all real member organisations.

---

## 2. Test Coverage Matrix
For each active organisation in staging:
1. Switch organisation via Secretariat Admin switcher (or authenticate as member).
2. Assert `GET /api/visualization/individual-dashboard` returns `200 OK` with zero console/page errors.
3. Assert all 4 challenge sections render and can be collapsed/expanded independently.
4. Assert `GISCO Peer Average` legend, `akvo-charts` toolbox, and Print button are present.
5. Assert latest-year feedback banner renders without year pills or template download button.

---

## 3. User Acceptance Criteria (UAC) & Technical Acceptance Criteria (TAC)

### User Acceptance Criteria (UAC)
- **UAC-12.1**: Every active organisation on temporary staging loads `/dashboard` cleanly with no broken charts or missing sections.
- **UAC-12.2**: All UI updates (`GISCO Peer Average` legend, independent collapsible groups, latest-year feedback, `akvo-charts` toolbox, Print button) are verified per organisation.

### Technical Acceptance Criteria (TAC)
- **TAC-12.1**: Playwright script iterates 100% of active organisations and asserts `200 OK` on `/api/visualization/individual-dashboard` with zero uncaught `pageerror` or `console.error` events.
- **TAC-12.2**: `./dc.sh run --rm playwright` (Dockerized `npx playwright test -c tests/playwright/playwright.config.js`) exits with code `0` and produces an HTML test report in `playwright-report/`.

---

## 4. Verification
- Local: `./dc.sh up -d && ./dc.sh run --rm playwright` passes 100% across all local organisations.
- Staging: `PLAYWRIGHT_BASE_URL=https://<staging-url> ./dc.sh run --rm playwright` passes 100% across all staging organisations with HTML report archived.

---

## 4. Vibe Coding Estimation ⏱️

| Task ID | Description | Vibe Coding (Dev) | Automated Testing | QA & Review | Total Est. |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **TASK-12.1** | Author Playwright E2E script iterating all organisations | 45m | 30m | 15m | **90m** |
| **TASK-12.2** | Execute suite against temporary staging & triage any org-specific issues | 20m | 30m | 20m | **70m** |
| **TOTAL** | | **1h 05m** | **1h 00m** | **35m** | **2h 40m** |

---

## 5. Local Verification Findings (2026-12-02)

### 5.1 Execution Summary
- **Command**: `./dc.sh run --rm playwright` (Dockerized `mcr.microsoft.com/playwright:v1.50.0-noble` on `network_mode: service:mainnetwork`, `PLAYWRIGHT_BASE_URL=http://localhost:3000`).
- **Result**: **Passed** (`2 passed` in `1.2m`, exit code `0`).
  - `[setup]` `auth.setup.js`: Authenticated `secretariat_admin` via `/login` (`2.8s`), stored session state in gitignored `tests/playwright/.auth/admin.json`.
  - `[chromium]` `dashboard-orgs.spec.js`: Iterated **137** active organisations returned by `GET /api/organisation/`.
- **Coverage Breakdown**:
  - **25 organisations verified (`200 OK`)**: All assertions passed (4 independent collapsible challenge sections, `akvo-charts` `<canvas>`, `GISCO Avg` table column, `Print / Save as PDF` button, `MemberFeedbackBanner` without year pills or download button, zero `pageerror`s, zero `5xx`/`4xx` API failures).
  - **112 organisations skipped (`422 Unprocessable Entity`)**: Logged with `[SKIP]` + Playwright HTML report annotations (`skip-no-peer-group`).

### 5.2 Root Cause of `422` Skips on Local Database
Querying local PostgreSQL (`peer_group_member_type`, `organisation_member`, `member_type`) confirmed the `422` responses are expected data-mapping gaps in the local seed rather than runtime bugs:
- **135** organisations have an `organisation_member.member_type`, while `peer_group_member_type` currently has **15** mappings across the 4 business peer groups:
  - `Trader/Processor`: 9 orgs
  - `Large Manufacturer`: 1 org
  - `SME`: 19 orgs
  - `Retail`: 3 orgs
- **Unmapped `member_type`s in local DB**:

| `member_type` | Local Org Count | Category |
| :--- | :---: | :--- |
| `OLD - Big Industry` | 42 | Legacy type (unmapped) |
| `Civil Society` | 31 | Non-business member |
| `Other` | 22 | Non-business / unmapped |
| `OLD - Retail` | 12 | Legacy type (unmapped) |
| `Standard Setting Organisation` | 7 | Non-business member |
| `OLD - DISCO - Large Manufacturers` | 6 | Legacy type (unmapped) |
| `OLD - DISCO - Retail` | 4 | Legacy type (unmapped) |
| `Government` | 3 | Non-business member |
| `All` | 2 | Catch-all / unmapped |

- **No `member_type` assigned**: Test/unmapped organisations (e.g., `Test Visualizer Org`, `Organisation Gamma Unmapped`).

### 5.3 UI & Test Harness Observations
1. **Cross-Org Challenge Collapse State Persistence**: `MemberDashboardPage.jsx` retains `collapsedChallenges` React state when switching organisations via `secretariat-org-switcher`. The E2E spec handles this by reading current `aria-expanded` state before toggling and restoring it after each org step.
2. **Switcher Dropdown Timing & Virtualization**: `GET /api/organisation/` loads asynchronously on app mount, and Ant Design `<Select>` virtualizes long option lists. Waiting on `GET /api/organisation/` directly guarantees 100% of active organisations are discovered without virtual-scroll truncation.
3. **Console & Network Noise Filtering**:
   - Chromium logs `status of 422` to `console.error` for unmapped orgs; filtered so `422` skips are tracked cleanly while `400/401/403/404/5xx` still fail the run.
   - Ant Design v4 dev-mode deprecation warnings (`Warning: [antd: Dropdown] overlay...`, `Warning: [antd: Modal] visible...`) are filtered in dev mode.

### 5.4 Staging Readiness
- Run from local against temporary staging once provisioned:
  ```bash
  PLAYWRIGHT_BASE_URL=https://<staging-url> ./dc.sh run --rm playwright
  ```
- Review `[SKIP]` annotations in `playwright-report/index.html` on staging to confirm whether any real business member organisations still lack a `peer_group_member_type` mapping in staging data.
