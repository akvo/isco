# Feature Specification: Member Dashboard Manager Feedback & Pre-Demo Refinements

> **Document Type**: Feature Specification (Phase 0: Planning & Estimation)  
> **Feature Number**: `014`  
> **Feature Name**: `member_dashboard_manager_feedback`  
> **Status**: `Approved`  
> **Author**: System Architect (`bmad-architect`) / Developer (`bmad-dev`)  
> **Scope**: Member Dashboard (`Header.jsx`, `MemberDashboardPage.jsx`, `IndicatorLineChartCard.jsx`, `/visualization/individual-dashboard`, `visualization_mapping.json`)  
> **Reference Docs**: [docs/lld/member_dashboard_lld.md](/docs/lld/member_dashboard_lld.md)

---

## Overview

This specification consolidates all **8 manager feedback items** raised prior to the 18:00 demo for the Individual Member Dashboard, ordered strictly from **Easy Fix** to **Hard Fix** and structured into **2 Asana tasks** (covering 6 sub-tasks):

- **Asana Task 1 — Easy Fix (P0, Pre-Demo | `TASK-01` – `TASK-04`)**: Top menu reorder (`Survey, Download, Dashboard`), remove chart `dataView`, reorder chart legend/series/table/CSV columns uniformly to `Member, GISCO, ISCO`, standardize `ratio` → `percentage` with `×100` scaling, filter org dropdown by `organisationInSameIsco` + backend same-ISCO RBAC, and relocate `Download CSV` to the data table.
- **Asana Task 2 — Hard Fix (P1, Post-Demo | `TASK-05` – `TASK-06`)**: Display all non-empty survey `Answer.comment` entries on chart hover, and remove `organisation.id` & `organisation.name` from `/visualization/individual-dashboard` JSON payload while preserving `403` cross-org RBAC.

---

## Requirements Discovery (5W1H)

- **Who**: `member_user`, `member_admin`, `secretariat_admin`.
- **What**:
  1. Reorder top navigation menu to `Survey`, `Download`, `Dashboard` (`TASK-01`).
  2. Remove the ECharts `dataView` table view action from the chart toolbox (`TASK-01`).
  3. Reorder the accompanying data table columns to `Year | Member | GISCO | ISCO` (`TASK-01`).
  4. Standardize all indicator units to `percentage` instead of `ratio` while preserving `×100` decimal scaling (`TASK-02`).
  5. Filter the `secretariat_admin` organisation dropdown by the same secretariat/ISCO scope and enforce matching backend RBAC (`TASK-03`).
  6. Move the `Download CSV` action from the chart toolbox into the accompanying data table area (`TASK-04`).
  7. Display survey question comments (`Answer.comment`) when hovering over chart data points (`TASK-05`).
  8. Prevent the `/visualization/individual-dashboard` JSON API payload from leaking/exposing `organisation.name` / traceability and ensure cross-organisation data access remains strictly blocked (`TASK-06`).
- **Where**:
  - **Configuration**: `/backend/source/config/visualization_mapping.json`
  - **Backend**: `/backend/routes/visualization.py`, `/backend/services/visualization_service.py`, `/backend/models/answer.py`, `/backend/models/organisation.py`
  - **Frontend**: `/frontend/src/components/layout/Header.jsx`, `/frontend/src/pages/member-dashboard/MemberDashboardPage.jsx`, `/frontend/src/pages/member-dashboard/IndicatorLineChartCard.jsx`, `/frontend/src/pages/member-dashboard/styles.scss`, `/frontend/src/static/ui-text.js`
- **When**: Pre-demo quick wins (`TASK-01`–`TASK-04`) targeted before the 18:00 demo; `TASK-05` and `TASK-06` scheduled as P1/P2 follow-ups pending stakeholder confirmation.
- **Why**: Improve navigation ergonomics, simplify chart UI, enforce consistent percentage units, restrict secretariat admins to their own ISCO member list, surface qualitative survey comments on charts, and eliminate organisation identity exposure in raw JSON responses.
- **How**: Update frontend navigation/chart/table presentation, migrate `type: "ratio"` indicators to `"percentage"`, scope `organisationInSameIsco` + backend ISCO RBAC checks, extract `Answer.comment` per `(indicator, year)` into `IndicatorSeriesPoint`, and decouple `organisation` identity from `IndividualDashboardResponse`.

### Domain Glossary (Ubiquitous Language)

| Term | Exact Codebase Symbol / Path |
| :--- | :--- |
| Secretariat Admin Role | `UserRole.secretariat_admin` (`/backend/models/user.py`) |
| Same-ISCO Organisation List | `optionValues.organisationInSameIsco` (`/frontend/src/pages/submission-progress/SubmissionProgress.jsx`) |
| Organisation ISCO Scope | `Organisation.isco_type` (`/backend/models/organisation.py`) |
| Indicator Card Component | `IndicatorLineChartCard` (`/frontend/src/pages/member-dashboard/IndicatorLineChartCard.jsx`) |
| Chart Data-View Toolbox | `toolbox.feature.dataView` in `IndicatorLineChartCard` |
| Chart CSV Export Toolbox | `toolbox.feature.myDownloadCsv` in `IndicatorLineChartCard` |
| Unit Scale Helper | `computeSeriesScaleFactor` in `IndicatorLineChartCard` |
| Dashboard API Response | `IndividualDashboardResponse` (`/backend/routes/visualization.py`) |
| Series Point DTO | `IndicatorSeriesPoint` (`/backend/routes/visualization.py`) |
| Question Comment Column | `Answer.comment` (`/backend/models/answer.py`) |

### Resolved Decisions (Ambiguity Check Closed)

1. **A1 (`TASK-06` — Resolved)**: Removing `organisation.id` and `organisation.name` from the `/visualization/individual-dashboard` JSON response (alongside existing `403` cross-organisation RBAC) is sufficient for now.
2. **A2 (`TASK-05` — Resolved)**: For multi-question indicators (e.g., `ID840 + ID841`), display **all** distinct non-empty `Answer.comment` entries for that `(indicator, year)` in the hover tooltip (formatted as bullet points / line breaks).
3. **A3 (`TASK-01` / `TASK-04` — Resolved)**: Reorder chart `legend`, `series`, `tableColumns`, and CSV export columns uniformly to `Member, GISCO, ISCO`.

---

## Architecture Overview & Data Flow

1. **Navigation & Dashboard Init** → User opens `/dashboard` via updated top navigation (`Survey`, `Download`, `Dashboard`); `secretariat_admin` selects a target organisation from `optionValues.organisationInSameIsco`.
2. **RBAC & Data Extraction** → `GET /visualization/individual-dashboard` validates user role and same-ISCO membership (`TASK-03`), then `VisualizationService` extracts answers and `Answer.comment` (`TASK-05`), evaluates formulas, merges benchmarks, and strips/scopes organisation identifiers if anonymized (`TASK-06`).
3. **Chart & Table Rendering** → `MemberDashboardPage` resolves display title from authenticated `user` / switcher state, and `IndicatorLineChartCard` renders percentage-formatted charts without `dataView`, hover tooltips with escaped comments, a `Member | GISCO | ISCO` table, and a table-level `Download CSV` button (`TASK-01`, `TASK-02`, `TASK-04`).

```mermaid
sequenceDiagram
    autonumber
    actor User as Member / Secretariat Admin
    participant FE as Frontend (/frontend/src/pages/member-dashboard/MemberDashboardPage.jsx)
    participant API as Backend Route (/backend/routes/visualization.py)
    participant Svc as VisualizationService (/backend/services/visualization_service.py)
    participant DB as PostgreSQL (Data / Answer / Organisation)

    User->>FE: Open Dashboard / Select Org (organisationInSameIsco)
    FE->>API: GET /visualization/individual-dashboard?organisation_id=...
    API->>DB: Verify user role & same isco_type access (TASK-03)
    API->>Svc: get_individual_dashboard(organisation_id, years, peer_group_id)
    Svc->>DB: Query Data & Answer (value + Answer.comment) (TASK-05)
    DB-->>Svc: Answers, Comments & Benchmarks
    Svc-->>API: IndividualDashboardResponse (percentage units, anonymized org) (TASK-02, TASK-06)
    API-->>FE: 200 OK JSON (or 403 Forbidden)
    FE-->>User: Render ECharts (no dataView, comment tooltip) + Table (Member, GISCO, ISCO + Download CSV)
```

---

## 1. Backend Implementation

### 1.1 Database Model & Migration
- **No database migrations required.**
  - `Answer.comment` (`Column(Text, nullable=True)`) already exists in `/backend/models/answer.py`.
  - `Organisation.isco_type` relationship already exists in `/backend/models/organisation.py`.

### 1.2 Service & Configuration Logic
- **Config (`/backend/source/config/visualization_mapping.json`) — `TASK-02`**:
  - Update the 7 indicators currently configured with `"type": "ratio"` to `"type": "percentage"`.
- **Service (`/backend/services/visualization_service.py`) — `TASK-05` & `TASK-06`**:
  - (`TASK-05`) Extend `extract_member_answers` to query `Answer.comment` alongside `Answer.value` and return non-empty comments indexed by `(year, question_id)`. Aggregate question comments per `(indicator, year)` using indicator `numerator_ids` / `denominator_ids` / formula IDs and attach `comments: Optional[List[str]]` to each series point.
  - (`TASK-06`) Support omitting/anonymizing `organisation.id` and `organisation.name` from `IndividualDashboardResponse` (resolving display context on the client from authenticated `user` / switcher state).

### 1.3 API Router
- **File**: `/backend/routes/visualization.py`
- **Endpoint**: `GET /visualization/individual-dashboard`
  - **RBAC (`TASK-03`)**: When `user.role == UserRole.secretariat_admin` and `organisation_id` is passed, verify the target organisation shares at least one `isco_type` with the admin's `user.organisation` (returning `403 Forbidden` otherwise). Regular `member_user` / `member_admin` remain restricted to `user.organisation` (`403 Forbidden` on mismatch).
  - **Updated `IndicatorSeriesPoint` (`TASK-05`)**:
    ```json
    {
      "year": 2024,
      "member": 0.72,
      "isco_median": 0.65,
      "gisco_median": 0.68,
      "comments": ["Verified by internal audit"]
    }
    ```
  - **Updated `IndividualDashboardResponse` (`TASK-06`)**:
    ```json
    {
      "organisation": null,
      "active_peer_group": { "id": 1, "code": "CHOC_MFR", "name": "Chocolate Manufacturers" },
      "years": [2022, 2023, 2024],
      "challenges": [],
      "peer_groups": [],
      "enable_peer_group_filter": true,
      "peer_aggregation": "median",
      "member_message": null,
      "member_messages": []
    }
    ```

---

## 2. Frontend Implementation

### 2.1 State Management & Localization
- **Store**: `store.useState` in `/frontend/src/pages/member-dashboard/MemberDashboardPage.jsx`:
  - (`TASK-03`) Switch `availableOrganisations` from `optionValues?.organisation` to `optionValues?.organisationInSameIsco` (filtering `o?.active`).
  - (`TASK-06`) Resolve displayed organisation name from `optionValues.organisationInSameIsco` (for `secretariat_admin`) or authenticated `user` organisation state instead of `dashboardData.organisation.name`.
- **Localization (`/frontend/src/static/ui-text.js`)**:
  - Add/verify tooltip comment section header and CSV button label if not already present (English/German/French fallback).

### 2.2 Components & UI
- **`/frontend/src/components/layout/Header.jsx` (`TASK-01`)**:
  - Reorder logged-in primary navigation `<Link>` elements to:
    1. `/survey` (`text.navSurvey`)
    2. `/download` (`text.navDownload`)
    3. `/dashboard` (`text.navDashboard`)
- **`/frontend/src/pages/member-dashboard/IndicatorLineChartCard.jsx` (`TASK-01`, `TASK-02`, `TASK-04`, `TASK-05`)**:
  - (`TASK-01`) Remove `toolbox.feature.dataView` from `rawConfig`.
  - (`TASK-01` / `TASK-04`) Reorder `legend.data`, `series`, `tableColumns`, and CSV export headers/rows uniformly to `Member`, `GISCO` (`gisco_median`), `ISCO` (`isco_median`) (with `Year` as the first column in the table and CSV).
  - (`TASK-02`) Preserve `×100` decimal scaling in `computeSeriesScaleFactor` even when `indicator.unit` is `"percentage"` (so `0.5` renders as `50.0%` instead of `0.5%`).
  - (`TASK-04`) Remove `toolbox.feature.myDownloadCsv` from ECharts `toolbox.feature` and render an Ant Design `<Button>` inside `.accompanying-data-grid` (hidden when `hideToolbox` is `true` for print mode).
  - (`TASK-05`) Replace `tooltip.valueFormatter` with a custom HTML-escaped `tooltip.formatter` displaying the year, series values (`%`), and wrapped question comments (when present).
- **`/frontend/src/pages/member-dashboard/styles.scss` (`TASK-04`, `TASK-05`)**:
  - Style the table-header toolbar holding the `Download CSV` button and constrain tooltip comment wrapping (`max-width`, `white-space: normal`).

#### Wireframe
```text
+-------------------------------------------------------------------------+
| ISCO | Survey | Download | Dashboard | Definitions | ...  [User]        |
+-------------------------------------------------------------------------+
| [Organisation Dropdown: filtered by organisationInSameIsco]             |
+-------------------------------------------------------------------------+
| Indicator Card Title                          [Global] [Percentage] [i] |
|   (ECharts Line Chart — saveAsImage only; hover shows % + Comments)     |
|                                                                         |
|   Data Table                                          [Download CSV]    |
|   +--------+----------+--------------------+--------------------+       |
|   | Year   | Member   | GISCO Peer Median  | ISCO Peer Median   |       |
|   +--------+----------+--------------------+--------------------+       |
|   | 2024   |   72.0%  |             68.0%  |             65.0%  |       |
|   +--------+----------+--------------------+--------------------+       |
+-------------------------------------------------------------------------+
```

---

## 3. User & Technical Acceptance Criteria (UAC & TAC)

### TASK-01: Navigation & Chart/Table Layout Cleanup
- **UAC-01.1**: Top navbar displays `Survey`, `Download`, `Dashboard` in that exact order when logged in.
- **UAC-01.2**: Chart toolbox no longer shows the `Data View` (table) icon.
- **UAC-01.3**: Accompanying table columns, chart legend, chart series order, and CSV export columns all follow `Member | GISCO | ISCO` (with `Year` first in table/CSV).
- **TAC-01.1**: `Header.jsx` link order, removal of `toolbox.feature.dataView`, and uniform `Member, GISCO, ISCO` order across `legend.data`, `series`, `tableColumns`, and CSV export are covered by Jest unit tests.

### TASK-02: Standardize All Indicator Units to Percentage
- **UAC-02.1**: No indicator card displays a `Ratio` unit badge; all display `Percentage`.
- **UAC-02.2**: Values previously stored as `0–1` decimals still display accurately as `0%–100%` (e.g., `0.45` → `45.0%`).
- **TAC-02.1**: Zero `"type": "ratio"` entries remain in `/backend/source/config/visualization_mapping.json`, and existing backend/frontend formula & chart tests pass.

### TASK-03: Filter Organisation Dropdown by Same Secretariat Admin
- **UAC-03.1**: `secretariat_admin` sees only active organisations sharing their secretariat/ISCO group in the dashboard dropdown.
- **TAC-03.1**: `MemberDashboardPage.jsx` consumes `optionValues.organisationInSameIsco`, and `GET /visualization/individual-dashboard` returns `403` if a `secretariat_admin` requests an `organisation_id` outside their `isco_type`.

### TASK-04: Move Download CSV Button from Chart Toolbox to Data Table
- **UAC-04.1**: `Download CSV` button appears next to/above the accompanying data table and downloads the indicator CSV file.
- **UAC-04.2**: The button is hidden during print/PDF export (`hideToolbox === true`).
- **TAC-04.1**: `toolbox.feature.myDownloadCsv` is removed from `rawConfig`; `IndicatorLineChartCard.test.jsx` verifies button click triggers CSV blob download.

### TASK-05: Display Survey Question Comments on Chart Hover
- **UAC-05.1**: Hovering a year on the chart displays any non-empty member comments attached to that indicator's underlying survey questions.
- **UAC-05.2**: Years without comments render cleanly without blank comment sections.
- **TAC-05.1**: `Answer.comment` is queried in `VisualizationService.extract_member_answers`; tooltip HTML escapes all comment strings to prevent XSS.

### TASK-06: Anonymize Dashboard JSON API Payload
- **UAC-06.1**: Inspecting `/visualization/individual-dashboard` JSON response reveals no `organisation.name` (or organisation PII) traceable to a member organisation, while the UI still displays the active title cleanly.
- **UAC-06.2**: Cross-organisation API requests by non-admin members or out-of-scope admins return `403 Forbidden`.
- **TAC-06.1**: `IndividualDashboardResponse` omits identifying `organisation` metadata (`id`, `name`); backend RBAC tests and frontend title fallback tests pass.

---

## 4. Verification & Testing

### 4.1 Automated Tests (Strictly via `./dc.sh`)
- **Backend Tests**: `./dc.sh exec backend pytest tests/ -k "visualization or dashboard or formula"`
- **Backend Coverage & Lint Gate (≥80%)**: `./dc.sh exec backend ./test.sh`
- **Backend Lint**: `./dc.sh exec backend flake8`
- **Frontend Tests**: `./dc.sh exec frontend yarn test --watchAll=false`
- **Frontend Lint & Format**: `./dc.sh exec frontend yarn lint && ./dc.sh exec frontend yarn prettier`

### 4.2 Manual Verification Steps
1. Start containers via `./dc.sh up -d`.
2. Log in as `secretariat_admin`, verify navbar order (`Survey`, `Download`, `Dashboard`), and confirm the dashboard dropdown lists only same-ISCO organisations.
3. Open a challenge section: confirm no `Ratio` unit tags exist, chart toolbox has no table view icon, table columns read `Year | Member | GISCO | ISCO`, and `Download CSV` is attached to the table and downloads valid CSV.
4. For `TASK-05` & `TASK-06`: hover points with comments to verify wrapped tooltip output, and inspect Network tab response for `/visualization/individual-dashboard` to verify organisation identity is not exposed and cross-org requests return `403`.

---

## 5. Epic & Vibe Coding Estimation ⏱️

> **Asana Breakdown Summary**: The 8 manager feedback items are organized into **2 Asana Tasks** (**Asana Task 1: Easy Fix** covering `TASK-01`–`TASK-04` for the 18:00 demo; **Asana Task 2: Hard Fix** covering `TASK-05`–`TASK-06` post-demo). Each sub-task is ≤4 hours.
> - **Confidence Level**: High (all decisions `A1`–`A3` resolved)
> - **Dependencies**: None

#### Asana Task 1: Member Dashboard — Easy Fix (Pre-Demo | P0)
| Sub-Task ID | Scope & Description | Vibe Coding (Dev) | Automated Testing | QA & Review | Total Est. Time |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **TASK-01** | **Navigation & Chart/Table Layout Cleanup** *(Menu `Survey, Download, Dashboard`; remove chart `dataView`; legend, series, table & CSV order `Member, GISCO, ISCO`)* | 10m | 10m | 5m | **25m (0.4h)** |
| **TASK-02** | **Standardize All Indicator Units to Percentage** *(Replace `ratio` with `percentage` while preserving `×100` scaling)* | 10m | 10m | 10m | **30m (0.5h)** |
| **TASK-03** | **Filter Organisation Dropdown by Same Secretariat Admin** *(`organisationInSameIsco` + backend same-ISCO RBAC check)* | 15m | 15m | 10m | **40m (0.7h)** |
| **TASK-04** | **Move Download CSV Button to Data Table** *(Remove `myDownloadCsv` from chart toolbox, render button on table, hide on print)* | 20m | 15m | 10m | **45m (0.75h)** |
| **Subtotal** | **Asana Task 1 Total (Easy Fix — Pre-Demo)** | **55m** | **50m** | **35m** | **140m (~2.35h)** |

#### Asana Task 2: Member Dashboard — Hard Fix (Post-Demo | P1)
| Sub-Task ID | Scope & Description | Vibe Coding (Dev) | Automated Testing | QA & Review | Total Est. Time |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **TASK-05** | **Display All Survey Question Comments on Chart Hover** *(Extract `Answer.comment` per indicator/year, show all non-empty comments in escaped ECharts tooltip)* | 40m | 30m | 20m | **90m (1.5h)** |
| **TASK-06** | **Anonymize Dashboard JSON API Payload** *(Remove `organisation.id` & `organisation.name` from `/visualization/individual-dashboard` JSON + verify `403` RBAC)* | 40m | 35m | 20m | **95m (1.6h)** |
| **Subtotal** | **Asana Task 2 Total (Hard Fix — Post-Demo)** | **80m** | **65m** | **40m** | **185m (~3.1h)** |

- **Grand Total (2 Asana Tasks / 6 Sub-Tasks)**: **325m (~5.4h)** (**135m** Dev-only).
