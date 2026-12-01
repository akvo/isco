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
- **Where**: Playwright E2E test suite (e.g., `/tests/playwright/` or `npx playwright test`).
- **When**: Executed against temporary staging (Task 3) prior to teardown.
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
- **TAC-12.2**: `npx playwright test` exits with code `0` and produces an HTML test report.

---

## 4. Verification
- `npx playwright test` passes 100% across all organisations with HTML report archived.

---

## 4. Vibe Coding Estimation ⏱️

| Task ID | Description | Vibe Coding (Dev) | Automated Testing | QA & Review | Total Est. |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **TASK-12.1** | Author Playwright E2E script iterating all organisations | 45m | 30m | 15m | **90m** |
| **TASK-12.2** | Execute suite against temporary staging & triage any org-specific issues | 20m | 30m | 20m | **70m** |
| **TOTAL** | | **1h 05m** | **1h 00m** | **35m** | **2h 40m** |
