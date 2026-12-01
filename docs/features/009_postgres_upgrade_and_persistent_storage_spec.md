# Feature Specification: PostgreSQL Version Upgrade & Persistent Storage

> **Document Type**: Feature Specification (Phase 0: Planning & Estimation)  
> **Feature Number**: `009`  
> **Feature Name**: `postgres_upgrade_and_persistent_storage`  
> **Status**: `Ready for Review & Approval`  
> **Base Branch**: `develop` or `main` (independent of `epic/685-epic-member-dashboard`)  
> **Scope**: Docker Compose, CI/Test DB Configuration, Persistent Volume & Alembic Compatibility  
> **Reference Docs**: [docker-compose.yml](/docker-compose.yml), [docker-compose.test.yml](/docker-compose.test.yml), [docker-compose.ci.yml](/docker-compose.ci.yml)

---

## 1. Overview & 5W1H

- **Who**: DevOps, Backend Engineers, QA Engineers.
- **What**: Upgrade PostgreSQL from `postgres:12-alpine` to the latest stable PostgreSQL (`postgres:17-alpine`) and ensure persistent storage (`pg-data`) is properly configured and migrated before spinning up temporary staging.
- **Where**:
  - `/docker-compose.yml`
  - `/docker-compose.test.yml`
  - `/docker-compose.ci.yml`
  - `/db/docker-entrypoint-initdb.d/000-init.sql`
  - `/db/script/dump-db.sh`, `/db/script/test-clean.sh`
  - `/backend/requirements.txt` & `/backend/migrations/versions/`
- **When**: Prerequisite before Task 3 (Temporary Staging).
- **Why**: PostgreSQL 12 is EOL; upgrading to the latest PostgreSQL ensures security, performance, and persistent storage readiness for staging and production.
- **How**: Update Docker image tags, verify `scram-sha-256` auth compatibility with `psycopg2-binary==2.9.1` and `pgadmin4`, and validate `alembic upgrade head` + full `./test.sh` suite.

---

## 2. Architecture & Impact Analysis

```mermaid
flowchart LR
    OldDB["PG 12 (pg-data)"] -->|pg_dumpall / dump-db.sh| Dump["SQL Dump"]
    Dump -->|psql / pg_restore| NewDB["PG 17 Alpine (New pg-data)"]
    NewDB --> Alembic["alembic upgrade head"]
    Alembic --> Backend["FastAPI + psycopg2-binary 2.9.1"]
    Backend --> Tests["./dc.sh exec backend ./test.sh"]
```

### Key Technical Risks & Mitigations
1. **Binary Volume Incompatibility**: Major PG versions cannot mount an existing PG 12 `pg-data` directory directly. Existing environments must dump (`./db/script/dump-db.sh`), recreate the `pg-data` volume, and restore.
2. **Authentication (`scram-sha-256` vs `md5`)**: PG 14+ defaults to `scram-sha-256`. `psycopg2-binary==2.9.1` supports `scram-sha-256`, but `pgadmin4:5.7` and `db/script/` must be smoke-tested.
3. **Custom `postgres -c` Flags**: Verify `docker-compose.test.yml` and `docker-compose.ci.yml` flags (`shared_buffers=128MB`, `fsync=off`, `synchronous_commit=off`, `full_page_writes=off`, `max_connections=100`, `bgwriter_lru_maxpages=0`, `client_min_messages=warning`) remain valid in PG 17.

---

## 3. User Acceptance Criteria (UAC) & Technical Acceptance Criteria (TAC)

### User Acceptance Criteria (UAC)
- **UAC-09.1**: Existing application workflows (login, surveys, downloads, member dashboard) operate normally on the upgraded PostgreSQL instance with zero data loss.
- **UAC-09.2**: Persistent storage retains database state across container restarts (`./dc.sh stop` / `./dc.sh up -d`).

### Technical Acceptance Criteria (TAC)
- **TAC-09.1**: `docker-compose.yml` and `docker-compose.test.yml` run `postgres:17-alpine` with persistent `pg-data` volume.
- **TAC-09.2**: `alembic upgrade head` completes cleanly from scratch and on migrated dumps without dialect or constraint errors.
- **TAC-09.3**: `./dc.sh exec backend ./test.sh` passes 100% with ≥ 80% coverage and 0 `flake8` errors.
- **TAC-09.4**: `psycopg2-binary==2.9.1`, `pgadmin`, and `db/script/dump-db.sh` authenticate cleanly with PostgreSQL 17 (`scram-sha-256`).

---

## 4. Verification
1. Recreate local `pg-data` volume and run `./dc.sh up -d`.
2. Run `./dc.sh exec backend alembic upgrade head`.
3. Run `./dc.sh exec backend ./test.sh` (all 341+ tests pass, ≥ 80% coverage, 0 flake8 errors).
4. Verify `pgadmin` and `db/script/dump-db.sh` connect cleanly.

---

## 4. Vibe Coding Estimation ⏱️

| Task ID | Description | Vibe Coding (Dev) | Automated Testing | QA & Review | Total Est. |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **TASK-09.1** | Update `postgres:17-alpine` in `docker-compose*.yml` & verify flags | 20m | 15m | 10m | **45m** |
| **TASK-09.2** | Verify `000-init.sql`, `dump-db.sh`, `alembic upgrade head`, and `./test.sh` | 25m | 25m | 15m | **65m** |
| **TASK-09.3** | Document PG upgrade & volume migration steps in `README.md` | 15m | 0m | 10m | **25m** |
| **TOTAL** | | **60m** | **40m** | **35m** | **2h 15m** |
