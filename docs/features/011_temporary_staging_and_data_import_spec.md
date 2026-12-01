# Feature Specification: Temporary Staging Environment & Member Data Import

> **Document Type**: Feature Specification (Phase 0: Planning & Estimation)  
> **Feature Number**: `011`  
> **Feature Name**: `temporary_staging_and_data_import`  
> **Status**: `Ready for Review & Approval`  
> **Scope**: Temporary Staging Deployment, Member Survey & Data Import, Teardown  
> **Dependencies**: [009_postgres_upgrade_and_persistent_storage_spec.md](/docs/features/009_postgres_upgrade_and_persistent_storage_spec.md), [010_member_dashboard_ui_and_print_spec.md](/docs/features/010_member_dashboard_ui_and_print_spec.md)

---

## 1. Overview & 5W1H

- **Who**: DevOps, Backend Engineers, QA Engineers.
- **What**: Spin up a temporary staging environment on the upgraded PostgreSQL instance, push the latest dashboard changes, import the Member Survey and member data into test/staging, and tear down the environment once Playwright verification (Task 4) completes.
- **Where**: Deployment / staging infrastructure, `backend/scripts/import_survey_schema.py`, `backend/seeder/peer_group.py`.
- **When**: Immediately after Task 1 & Task 2 are complete.
- **Why**: Enables realistic end-to-end verification across all real member organisations without risking production data.

---

## 2. Execution Flow

```mermaid
flowchart TD
    A["Deploy Temporary Staging (PG Latest)"] --> B["Run alembic upgrade head"]
    B --> C["Run python -m seeder.peer_group"]
    C --> D["Import Member Survey & Member Data"]
    D --> E["Run Playwright E2E Suite (Spec 012)"]
    E --> F["Delete Temporary Staging Environment"]
```

---

## 3. User Acceptance Criteria (UAC) & Technical Acceptance Criteria (TAC)

### User Acceptance Criteria (UAC)
- **UAC-11.1**: Temporary staging is accessible and reflects the latest dashboard UI and backend changes.
- **UAC-11.2**: Real/anonymized Member Survey schema and member data are visible on `/dashboard` for all organisations.
- **UAC-11.3**: Temporary staging is completely deleted after Playwright E2E testing finishes.

### Technical Acceptance Criteria (TAC)
- **TAC-11.1**: Staging runs on the upgraded PostgreSQL 17 instance with `alembic upgrade head` and `python -m seeder.peer_group` applied.
- **TAC-11.2**: `/api/health-check` returns `200 OK` and `/api/visualization/individual-dashboard` returns `200 OK` for seeded organisations.
- **TAC-11.3**: Post-test teardown removes all temporary staging containers/volumes/cloud resources.

---

## 4. Verification & Teardown
- Confirm `/api/health-check` returns `200 OK` and `/dashboard` loads for sample organisations.
- After Spec `012` passes, destroy the temporary staging cluster/containers and verify no orphaned cloud resources remain.

---

## 4. Vibe Coding Estimation ⏱️

| Task ID | Description | Vibe Coding (Dev) | Automated Testing | QA & Review | Total Est. |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **TASK-11.1** | Provision temporary staging & deploy latest branch | 30m | 10m | 10m | **50m** |
| **TASK-11.2** | Import Member Survey schema & member data into staging | 30m | 15m | 15m | **60m** |
| **TASK-11.3** | Tear down temporary staging after E2E sign-off | 15m | 0m | 10m | **25m** |
| **TOTAL** | | **1h 15m** | **25m** | **35m** | **2h 15m** |
