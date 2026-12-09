# Feature Specification: Member Dashboard Partner Feedback — Peer Group Access Gating & Last-Year Cutoff

> **Document Type**: Feature Specification (Phase 0: Planning & Estimation)  
> **Feature Number**: `015`  
> **Feature Name**: `member_dashboard_partner_feedback`  
> **Status**: `Implemented`  
> **Author**: System Architect (`bmad-architect`) / Developer (`bmad-dev`)  
> **Scope**: Member Dashboard Access Control (Peer Group Gating) & Year Cutoff Filter (`<= Last Year`)  
> **Reference Docs**: [docs/lld/member_dashboard_lld.md](/docs/lld/member_dashboard_lld.md), [docs/features/014_member_dashboard_manager_feedback_spec.md](/docs/features/014_member_dashboard_manager_feedback_spec.md)

---

## Overview

This specification consolidates two post-demo **Partner Feedback** items into **1 combined Asana/GitHub task** (`Member Dashboard — Partner Feedback: Peer Group Access Gating & Last-Year Cutoff`):

1. **Peer-Group Dashboard Access Gating (`TASK-01`)**: Hide the `Dashboard` menu item and block `/dashboard` + `/visualization/individual-dashboard` access for member organisations outside any described peer group, while keeping `Dashboard` accessible to `secretariat_admin` users with a peer-group-filtered organisation dropdown.
2. **Last-Year Data & Feedback Cutoff (`TASK-02`)**: Restrict all dashboard time-series data, query parameters (`?years=`), and `MemberMessage` feedback banners to `<= (current_year - 1)` across all roles.

---

## Requirements Discovery (5W1H)

- **Who**: `member_user`, `member_admin`, `secretariat_admin`.
- **What**:
  1. Compute peer-group eligibility (`has_dashboard_access`) on `GET /user/me` and `has_peer_group` on `GET /organisation/isco` (`TASK-01`).
  2. Hide the `Dashboard` navbar link in `Header.jsx` and silently redirect unmapped members from `/dashboard` to `/` in `App.js` (`TASK-01`).
  3. Enforce hard `403 Forbidden` on `GET /visualization/individual-dashboard` for unmapped members even when `?peer_group_id=` is passed (`TASK-01`).
  4. Filter the `secretariat_admin` dashboard dropdown to peer-group-mapped organisations and auto-select the first mapped org when the admin's own org has no peer group (`TASK-01`).
  5. Enforce `max_allowed_year = current_year - 1` in `BenchmarkService.resolve_years()` (including explicit `?years=` query params) and `MemberMessage` resolution (`TASK-02`).
- **Where**:
  - **Backend**: `/backend/models/user.py`, `/backend/models/organisation.py`, `/backend/routes/user.py`, `/backend/routes/organisation.py`, `/backend/routes/visualization.py`, `/backend/services/benchmark_service.py`, `/backend/services/visualization_service.py`
  - **Frontend**: `/frontend/src/components/layout/Header.jsx`, `/frontend/src/App.js`, `/frontend/src/pages/member-dashboard/MemberDashboardPage.jsx`
- **When**: Post-demo partner feedback item (`015`), ready for `/1-research` or `/2-implement`.
- **Why**: Prevent non-peer-group organisations from seeing an empty/error dashboard entry and ensure incomplete/unpublished current-year survey data never appears on the dashboard.
- **How**: Reuse `OrganisationMember` → `PeerGroupMemberType` mapping for eligibility checks and clamp `BenchmarkService.resolve_years()` + `MemberMessage` queries to `<= current_year - 1`.

### Domain Glossary (Ubiquitous Language)

| Term | Exact Codebase Symbol / Path |
| :--- | :--- |
| User Profile Schema | `UserOrgDict` (`/backend/models/user.py`) |
| Organisation Schema | `OrganisationDict` / `OrganisationIscoDict` (`/backend/models/organisation.py`) |
| Current User Endpoint | `GET /user/me` (`/backend/routes/user.py`) |
| Same-ISCO Orgs Endpoint | `GET /organisation/isco` (`/backend/routes/organisation.py`) |
| Org Member-Type Link | `OrganisationMember` (`/backend/models/organisation_member.py`) |
| Peer Group Mapping | `PeerGroupMemberType` (`/backend/models/peer_group.py`) |
| Year Resolver | `BenchmarkService.resolve_years` (`/backend/services/benchmark_service.py`) |
| Dashboard Service | `VisualizationService.get_individual_dashboard` (`/backend/services/visualization_service.py`) |
| Annual Member Feedback | `MemberMessage` (`/backend/models/member_message.py`) |
| Navbar Component | `Header` (`/frontend/src/components/layout/Header.jsx`) |
| Route Guard & App Shell | `App` (`/frontend/src/App.js`) |
| Dashboard Page | `MemberDashboardPage` (`/frontend/src/pages/member-dashboard/MemberDashboardPage.jsx`) |

### Resolved Design Decisions (`/grill-me`)

1. **D1 (Unmapped Member URL & API Behavior)**: Member users (`member_user`, `member_admin`) belonging to an organisation outside any described peer group do not see the `Dashboard` menu link, are **silently redirected to Home (`/`)** if navigating directly to `/dashboard`, and receive **`403 Forbidden`** from `GET /visualization/individual-dashboard` (closing the `?peer_group_id=` bypass).
2. **D2 (Secretariat Admin Behavior)**: `secretariat_admin` users always see the `Dashboard` menu link (`has_dashboard_access: true`), see only peer-group-mapped organisations (`has_peer_group: true`) in the dashboard organisation dropdown, and auto-select the first mapped organisation if their own secretariat organisation has no peer group.
3. **D3 (Year Cutoff Role Scope)**: The "data till last year only" (`max_year = current_year - 1`) cutoff applies uniformly to **all roles including `secretariat_admin`**.
4. **D4 (Year Cutoff Strictness)**: Both explicit `?years=` query parameters and `MemberMessage` feedback banners are clamped to `<= last_year` (zero current-year data or feedback leakage).

---

## Architecture Overview & Data Flow

1. **Session Init (`/user/me` & `/organisation/isco`)** → Backend computes `has_dashboard_access` (`True` for `secretariat_admin`, else `OrganisationMember` ⋈ `PeerGroupMemberType` check) and returns `has_peer_group` per organisation on `/organisation/isco` via a single batched query.
2. **UI Menu & Route Guard** → `Header.jsx` hides `Dashboard` unless `isAdmin || user?.has_dashboard_access`; `App.js` silently redirects unmapped members hitting `/dashboard` to `/`.
3. **Dashboard API & Year Clamping** → `GET /visualization/individual-dashboard` blocks unmapped members with `403`, `MemberDashboardPage.jsx` auto-selects the first mapped org for `secretariat_admin` when needed, and `BenchmarkService.resolve_years()` + `VisualizationService` clamp all series and `MemberMessage` records to `<= current_year - 1`.

```mermaid
sequenceDiagram
    autonumber
    actor User as Member / Secretariat Admin
    participant FE as Frontend (Header.jsx / App.js / MemberDashboardPage.jsx)
    participant UserAPI as /user/me & /organisation/isco
    participant VisAPI as /visualization/individual-dashboard
    participant Svc as BenchmarkService & VisualizationService
    participant DB as PostgreSQL

    User->>FE: Load App / Navigate
    FE->>UserAPI: GET /user/me (+ /organisation/isco if admin)
    UserAPI->>DB: Batch check OrganisationMember -> PeerGroupMemberType
    DB-->>UserAPI: Mapped org IDs
    UserAPI-->>FE: has_dashboard_access & has_peer_group flags
    alt Unmapped Member
        FE-->>User: Hide Dashboard link & redirect /dashboard -> /
    else Authorized User
        FE->>VisAPI: GET /visualization/individual-dashboard?organisation_id=...
        VisAPI->>DB: Verify role & peer group eligibility (403 if unmapped member)
        VisAPI->>Svc: resolve_years(years) -> clamp <= current_year - 1
        Svc->>DB: Query Data/Answer & MemberMessage (year <= last_year)
        DB-->>Svc: Clamped results
        Svc-->>VisAPI: IndividualDashboardResponse (till last year only)
        VisAPI-->>FE: 200 OK JSON
    end
```

---

## 1. Backend Implementation

### 1.1 Database Model & Migration
- **No database migrations required.**
  - All eligibility checks use existing `OrganisationMember` and `PeerGroupMemberType` tables.
  - All year filtering uses existing `Data.submitted` and `MemberMessage.year` columns.

### 1.2 Service & Helper Logic
- **Shared Peer-Group Eligibility Helper** (e.g., in `/backend/services/visualization_service.py` or `/backend/middleware.py`):
  - `get_peer_group_mapped_org_ids(session: Session, org_ids: List[int]) -> Set[int]`: Single batched query joining `OrganisationMember` and `PeerGroupMemberType` where `OrganisationMember.organisation.in_(org_ids)` (zero N+1 queries).
  - `organisation_has_peer_group(session: Session, organisation_id: Optional[int]) -> bool`: Convenience wrapper returning `bool(organisation_id and organisation_id in get_peer_group_mapped_org_ids(session, [organisation_id]))`.
- **`BenchmarkService.resolve_years()` (`/backend/services/benchmark_service.py`) — `TASK-02`**:
  - Compute `max_allowed_year = datetime.now().year - 1`.
  - If explicit `years` list is passed: return `sorted({y for y in years if y <= max_allowed_year})`.
  - Otherwise: compute `config_end_year = self.config.get("end_year")`; set `end_year = min(config_end_year, max_allowed_year)` if `config_end_year` is not `None`, else `max_allowed_year`; return `list(range(start_year, end_year + 1))` (or `[]` if `start_year > end_year`).
- **`VisualizationService.get_individual_dashboard()` (`/backend/services/visualization_service.py`) — `TASK-02`**:
  - Filter `MemberMessage` queries strictly using `MemberMessage.year.in_(resolved_years)` (so current-year feedback messages are never returned in `member_message` or `member_messages`).
  - Resolve primary `member_msg` using **`resolved_years`** (never raw `years`), i.e., `if len(resolved_years) == 1: ...`.
- **Explicit Out-of-Scope Quarantine (`TASK-02`)**:
  - `GET /visualization/member-messages/template` (`/backend/routes/visualization.py`) is an admin template generator and **remains out-of-scope** so secretariat admins can still prepare current-year feedback templates.

### 1.3 API Routers
- **`/backend/models/user.py` & `/backend/routes/user.py` (`GET /user/me`) — `TASK-01`**:
  - Add `has_dashboard_access: bool` to `UserOrgDict`.
  - In `me()`: set `res["has_dashboard_access"] = True` when `user.role == UserRole.secretariat_admin`, else `organisation_has_peer_group(session, user.organisation)`.
- **`/backend/models/organisation.py` & `/backend/routes/organisation.py` (`GET /organisation/isco`) — `TASK-01`**:
  - Define `OrganisationIscoDict(OrganisationDict)` with `has_peer_group: Optional[bool] = None` so `GET /organisation/isco` (`response_model=List[OrganisationIscoDict]`) preserves the field while leaving `OrganisationDict` backwards-compatible for `/organisation` and `/user/me`.
  - Compute `mapped_org_ids = get_peer_group_mapped_org_ids(session, org_ids)` in one batched query and attach `"has_peer_group": o.id in mapped_org_ids` to each serialized org dict.
- **`/backend/routes/visualization.py` (`GET /visualization/individual-dashboard`) — `TASK-01`**:
  - For non-`secretariat_admin` users (`member_user`, `member_admin`), check `if not organisation_has_peer_group(session, target_org_id): raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Your organisation is not assigned to an eligible peer group")` **before** calling `service.get_individual_dashboard(...)` (closing the `?peer_group_id=` bypass).

---

## 2. Frontend Implementation

### 2.1 State Management
- `store` (`user`, `optionValues.organisationInSameIsco`) in `/frontend/src/App.js`:
  - `user.has_dashboard_access` is populated automatically from `GET /user/me`.
  - `optionValues.organisationInSameIsco[i].has_peer_group` is populated automatically from `GET /organisation/isco`.

### 2.2 Components & UI
- **`/frontend/src/components/layout/Header.jsx` (`TASK-01`)**:
  - Render `<Link to="/dashboard">{text.navDashboard}</Link>` only when `isLoggedIn && (isAdmin || user?.has_dashboard_access)`.
- **`/frontend/src/App.js` (`TASK-01`)**:
  - Wrap `/dashboard` route so that when `user` is loaded and `!(user.role === "secretariat_admin" || user.has_dashboard_access)`, it renders `<Navigate to="/" replace />` (silent redirect to Home).
- **`/frontend/src/pages/member-dashboard/MemberDashboardPage.jsx` (`TASK-01` & `TASK-02`)**:
  - Filter `availableOrganisations` to `(optionValues?.organisationInSameIsco || []).filter((o) => o?.active && o?.has_peer_group !== false)` (treating `has_peer_group === true` as eligible when flag is present).
  - **Race-Condition Prevention (`secretariat_admin`)**: When `isAdmin` and the admin's own organisation is not peer-group-mapped (or `selectedOrgId` is not present in `availableOrganisations`), defer `fetchDashboard` until `optionValues.organisationInSameIsco` has loaded, then auto-select `availableOrganisations[0].id`. If `availableOrganisations` is empty after loading, render `<Empty />` without triggering a `422` API call.
  - Set `activeYear` fallback to `new Date().getFullYear() - 1` when `dashboardData?.years` is empty (`TASK-02`).

---

## 3. User & Technical Acceptance Criteria (UAC & TAC)

### TASK-01: Peer-Group Dashboard Access Gating & Admin Dropdown Filtering
- **UAC-01.1**: Members whose organisation is outside any described peer group do not see the `Dashboard` link in the navbar and are silently redirected to `/` if navigating directly to `/dashboard`.
- **UAC-01.2**: `secretariat_admin` users always see `Dashboard`, see only peer-group-mapped organisations in the dropdown, and default cleanly to the first mapped organisation if their own secretariat org has no peer group.
- **TAC-01.1**: `GET /user/me` returns accurate `has_dashboard_access`; `GET /organisation/isco` returns `has_peer_group` via a single batched query (no N+1); `GET /visualization/individual-dashboard` returns `403 Forbidden` for unmapped members even when `?peer_group_id=` is provided.

### TASK-02: Last-Year Data & Feedback Cutoff
- **UAC-02.1**: Dashboard charts, tables, XLSX exports, subtitle year ranges, and feedback banners display data only up to `current_year - 1` for all roles (including `secretariat_admin`).
- **TAC-02.1**: `BenchmarkService.resolve_years()` caps default and explicit `?years=` values at `current_year - 1`, and `MemberMessage` queries exclude `year >= current_year`.

---

## 4. Verification & Testing

### 4.1 Automated Tests (Strictly via `./dc.sh`)
- **Backend Coverage & Lint Gate (≥80%)**: `./dc.sh exec backend ./test.sh`
- **Backend Flake8**: `./dc.sh exec backend flake8`
- **Frontend Tests**: `./dc.sh exec frontend yarn test --watchAll=false`
- **Frontend Lint**: `./dc.sh exec frontend yarn lint`

> **Test Audit Note**: During `/1-research` / `/2-implement`, audit and update:
> - `/frontend/src/components/layout/Header.test.jsx`: add `has_dashboard_access: true` to mock `s.user` and test `has_dashboard_access: false` (hides `Dashboard` link).
> - `/frontend/src/pages/member-dashboard/MemberDashboardPage.test.jsx`: add tests for `secretariat_admin` waiting on `organisationInSameIsco` + auto-selecting first mapped org without `422`, and rendering `<Empty />` when 0 mapped orgs exist.
> - `/backend/tests/test_001_auth.py`: verify `test_get_user_me` handles `has_dashboard_access`.
> - `/backend/tests/test_visualization.py` & `/backend/tests/test_benchmark_service.py`: update any assertions using `datetime.now().year` or current-year `Data` submissions to match `<= current_year - 1`, and verify `resolved_years` clamping on `MemberMessage`.

### 4.2 Manual Verification Steps
1. Start containers via `./dc.sh up -d`.
2. Log in as a member outside any peer group: confirm `Dashboard` menu link is hidden, navigating to `/dashboard` redirects to `/`, and `GET /visualization/individual-dashboard?peer_group_id=1` returns `403`.
3. Log in as `secretariat_admin`: confirm `Dashboard` menu is visible, dropdown excludes unmapped orgs, and all chart/table/feedback years stop at `last_year` (`2025`).

---

## 5. Epic & Vibe Coding Estimation ⏱️

> **Task Breakdown**: Tracked as **1 combined Asana/GitHub task** (`Member Dashboard — Partner Feedback: Peer Group Access Gating & Last-Year Cutoff`) with 2 internal implementation sub-tasks.
> - **Confidence Level**: High (all 4 design decisions D1–D4 resolved)
> - **Dependencies**: None

| Task ID | Sub-Task & Description | Vibe Coding (Dev) | Automated Testing | QA & Review | Total Est. Time | Priority |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **TASK-01** | **Peer-Group Dashboard Access Gating & Admin Dropdown Filtering** *(`has_dashboard_access` on `/user/me`, `has_peer_group` on `/organisation/isco`, `403` guard on `/visualization/individual-dashboard`, `Header.jsx` + `App.js` redirect + `MemberDashboardPage.jsx` auto-select)* | 30m | 25m | 15m | **70m (~1.2h)** | P1 |
| **TASK-02** | **Last-Year Data & Feedback Cutoff** *(Clamp `BenchmarkService.resolve_years()` & explicit `?years=` + `MemberMessage` queries to `<= current_year - 1` for all roles; align existing tests)* | 20m | 20m | 10m | **50m (~0.8h)** | P1 |
| **Total** | **1 Combined Partner Feedback Task** | **50m** | **45m** | **25m** | **120m (2.0h)** | **P1** |
