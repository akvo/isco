# Feature Specification: [MD-12] Test Environment Prod DB Pointing & Verification

> **Document Type**: Feature Specification (Phase 0: Planning & Estimation)  
> **Feature Number**: `011`  
> **Feature Name**: `temporary_staging_and_data_import`  
> **Status**: `Ready for Review & Approval`  
> **Scope**: `isco-test` DB Pointing (Duplicated Prod DB), Email/Third-Party Safety Guardrails, Seeder Verification & Rollback  
> **Dependencies**: [009_postgres_upgrade_and_persistent_storage_spec.md](/docs/features/009_postgres_upgrade_and_persistent_storage_spec.md), [010_member_dashboard_ui_and_print_spec.md](/docs/features/010_member_dashboard_ui_and_print_spec.md)

---

## 1. Overview & 5W1H

- **Who**: DevOps, Backend Engineers, QA Engineers.
- **What**: Instead of spinning up a separate staging cluster and importing exported survey schemas, DevOps duplicates the Production database on PostgreSQL 17 and temporarily points the existing **`isco-test`** Kubernetes environment (`database-url` secret) to that duplicated Production DB for a ~1 hour test window, disables outbound SMTP during the window, runs Member Dashboard migrations/seeders and Playwright E2E (`Spec 012`), then repoints `isco-test` back to its original test DB and drops the duplicated DB.
- **Where**: `isco-test` Kubernetes deployment/secret (`database-url`, `email-host`), `backend/seeder/peer_group.py`, `backend/scripts/import_member_messages.py` (optional), `tests/playwright/`.
- **When**: Immediately after Task 1 & Task 2 are complete (~1 hour verification window).
- **Why**: Enables realistic end-to-end verification across all real member organisations with production data without risking production data or triggering unintended external communications.

---

## 2. Execution Flow

```mermaid
flowchart TD
    A["DevOps: Duplicate Prod DB to Temporary PG 17 DB"] --> B["DevOps: Set EMAIL_HOST=127.0.0.1 & Point isco-test database-url to Duplicated DB"]
    B --> C["Backend: alembic upgrade head (on pod boot) + python -m seeder.peer_group"]
    C --> D["Optional: python -m scripts.import_member_messages & Prepare E2E Admin Credential"]
    D --> E["QA/Dev: Run Playwright E2E Suite from Local (Spec 012)"]
    E --> F["DevOps: Repoint isco-test Back to Original Test DB, Restore EMAIL_HOST & Drop Duplicated Prod DB"]
```

---

## 3. Outbound Email & Third-Party Safety Audit

### 3.1 Zero Automatic Background Triggers
- There are **no** Kubernetes `CronJob`s, Celery/APScheduler workers, or startup hooks in `backend/main.py`, `backend/run-prod.sh`, `backend/seeder/peer_group.py`, or `backend/scripts/import_member_messages.py` that send emails or call external APIs.
- Restarting `isco-test` against the duplicated Prod DB (`alembic upgrade head && python main.py`) produces **0 outbound emails** and **0 third-party requests**.

### 3.2 SMTP Email Guardrail (`backend/util/mailer.py`)
- **Risk**: The duplicated Prod DB contains real member and Secretariat Admin email addresses, while `isco-test` holds live SMTP credentials in Kubernetes Secret `isco`.
- **Safe E2E Surface**: Endpoints exercised by Member Dashboard and Playwright (`POST /api/user/login`, `GET /api/user/me`, `GET /api/organisation/`, `GET /api/visualization/individual-dashboard`, `GET/PUT /api/admin/peer-groups`) **never** call `Email.send()`.
- **Endpoints That Trigger Email (Do NOT Invoke During Window)**:
  - `backend/routes/user.py` (register, invite, admin approve, forgot password, resend verification)
  - `backend/routes/data.py` (survey submission with `submitted=True` notifies Secretariat Admins)
  - `backend/routes/collaborator.py` (adding a collaborator emails the target organisation's users)
  - `backend/routes/download.py` & `backend/routes/download_summary.py` (download request/approval and OTP emails)
  - `backend/routes/feedback.py` (legacy feedback submission)
- **Mandatory Kill-Switch**: Override `EMAIL_HOST=127.0.0.1` (or `disabled.invalid`) on `isco-test` for the duration of the DB swap. `Email.send()` wraps SMTP delivery in `try/except` and returns `False` inside `BackgroundTasks` without raising HTTP 500s, guaranteeing zero emails leave the cluster even if a user-facing form is accidentally triggered.
- **Pitfall Warning**: **NEVER** set `TESTING=true` on the `isco-test` pod to silence emails — `backend/db/connection.py` appends `_test` to `DATABASE_URL` whenever `TESTING` is truthy, which breaks DB connectivity.

### 3.3 Third-Party Isolation Summary

| Integration / Library | Location | Behavior During `isco-test` Pointing Window |
| :--- | :--- | :--- |
| **Auth0 (`fastapi-auth0`)** | `backend/requirements.txt`, `CLIENT_ID` | **Safe (Unused).** Runtime authentication uses local JWT (`python-jose` + `bcrypt` in `backend/middleware.py`). Zero external Auth0 calls. |
| **Google Cloud Storage** | `backend/util/storage.py` | **Safe.** `BUCKET_FOLDER=test` (`ci/deploy.sh`) isolates paths in `isco-storage` from `production/`, and Member Dashboard routes do not upload or delete GCS objects. |
| **Excel Generation** | `backend/util/sheets.py` | **Safe.** Generates local `.xlsx` exports via `pandas`/`openpyxl` only (no Google Sheets API). |
| **Webhooks / Analytics** | `backend/`, `frontend/src/` | **Safe (None).** Zero Sentry, Google Analytics, Slack webhooks, or outbound HTTP notifications. |

### 3.4 Survey ID Resolution & E2E Login Notes
- **Do NOT run `backend/scripts/import_survey_schema.py`** on the duplicated Prod DB: real Member Survey forms, questions, and member answers already exist with canonical production IDs. Because `backend/source/config/test/id_mapping.json` does not exist and `BUCKET_FOLDER=test`, `SurveyIdResolver` automatically passes canonical production IDs through unchanged.
- Prepare a known `secretariat_admin` credential (or update a test-only credential strictly inside the duplicated Prod DB) for Playwright's `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD`.

---

## 4. User Acceptance Criteria (UAC) & Technical Acceptance Criteria (TAC)

### User Acceptance Criteria (UAC)
- **UAC-11.1**: `isco-test` is accessible and reflects the latest Member Dashboard UI and backend changes against the duplicated Production DB.
- **UAC-11.2**: Real Member Survey schema and member data are visible on `/dashboard` across organisations with zero unintended emails or third-party notifications sent to production users.
- **UAC-11.3**: After Playwright E2E testing is confirmed, `isco-test` is repointed back to its original test DB, `EMAIL_HOST` is restored, and the duplicated Prod DB is dropped.

### Technical Acceptance Criteria (TAC)
- **TAC-11.1**: `isco-test` runs against the duplicated PostgreSQL 17 Prod DB with `EMAIL_HOST=127.0.0.1` (SMTP disabled), `alembic upgrade head` applied, and `python -m seeder.peer_group` executed.
- **TAC-11.2**: `/api/health-check` returns `200 OK`, `/api/visualization/individual-dashboard` returns `200 OK` for mapped organisations, and `Spec 012` Playwright E2E passes from local against `isco-test`.
- **TAC-11.3**: Post-test rollback restores `isco-test` `database-url` and `EMAIL_HOST` to original test values and deletes the temporary duplicated Prod DB.

---

## 5. Verification & Rollback Checklist
1. Confirm `EMAIL_HOST=127.0.0.1` and `database-url` points to the duplicated PG 17 Prod DB on `isco-test`.
2. Confirm pod startup runs `alembic upgrade head` cleanly and execute `python -m seeder.peer_group` (plus `python -m scripts.import_member_messages` if needed).
3. Confirm `/api/health-check` returns `200 OK` and run local Playwright (`PLAYWRIGHT_BASE_URL=https://<isco-test-url> ./dc.sh run --rm playwright`).
4. After sign-off, repoint `isco-test` `database-url` back to the original test DB, restore `EMAIL_HOST`, verify `isco-test` health, and drop the duplicated Prod DB.

---

## 6. Vibe Coding Estimation ⏱️

| Task ID | Description | Vibe Coding (Dev) | Automated Testing | QA & Review | Total Est. |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **TASK-11.1** | Coordinate DevOps Prod DB duplicate, `EMAIL_HOST=127.0.0.1`, & `isco-test` pointing | 20m | 10m | 10m | **40m** |
| **TASK-11.2** | Verify `alembic upgrade head`, `seeder.peer_group`, & E2E admin credential on `isco-test` | 20m | 15m | 15m | **50m** |
| **TASK-11.3** | Rollback `isco-test` DB/SMTP pointing & drop duplicated Prod DB after E2E sign-off | 15m | 0m | 10m | **25m** |
| **TOTAL** | | **55m** | **25m** | **35m** | **1h 55m** |
