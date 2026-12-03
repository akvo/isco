# Feature Specification: Configurable Peer Aggregation Strategy

> **Document Type**: Feature Specification (Phase 0: Planning & Estimation)  
> **Feature Number**: `013`  
> **Feature Name**: `configurable_peer_aggregation_strategy`  
> **Status**: `Ready for Review & Approval`  
> **Issue**: [#712](https://github.com/akvo/isco/issues/712) (Part of Epic [#685](https://github.com/akvo/isco/issues/685))  
> **Scope**: `visualization_mapping.json`, `BenchmarkService`, `VisualizationService`, Frontend Labels  
> **Reference Docs**: [VISUALIZATION_DASHBOARD.md](/docs/VISUALIZATION_DASHBOARD.md), [benchmark_service.py](/backend/services/benchmark_service.py)

---

## 1. Overview & 5W1H

- **Who**: Secretariat Admins (`secretariat_admin`), Backend Engineers, Member Users (`member_user`, `member_admin`).
- **What**: Make the peer benchmark cohort aggregation strategy declaratively configurable in `backend/source/config/visualization_mapping.json` via `"peer_aggregation"`, defaulting to `"median"` and supporting `"median"`, `"mean"`, `"min"`, and `"max"` (with optional per-indicator override).
- **Where**:
  - `/backend/source/config/visualization_mapping.json`
  - `/backend/services/benchmark_service.py`
  - `/backend/services/visualization_service.py`
  - `/backend/routes/visualization.py`
  - `/frontend/src/pages/member-dashboard/IndicatorLineChartCard.jsx`
  - `/frontend/src/static/ui-text.js`
  - `/docs/VISUALIZATION_DASHBOARD.md`
- **When**: Included in Issue `#712`.
- **Why**: Allows ISCO/GISCO to switch cohort aggregation between median (default, outlier-resistant) and other strategies (`mean`, `min`, `max`) declaratively in config without code deployments.
- **How**:
  1. Add `"peer_aggregation": "median"` to `visualization_mapping.json` (and optional `peer_aggregation` per indicator).
  2. In `BenchmarkService`, implement a strategy map (`AGGREGATION_STRATEGIES = {"median": statistics.median, "mean": statistics.mean, "min": min, "max": max}`) with fallback to `"median"` and `N >= 3` anonymity gating.
  3. Expose `"peer_aggregation"` in `IndividualDashboardResponse` so the frontend can display the matching label (`Median` / `Average` / `Min` / `Max`) if configured.

---

## 2. User Acceptance Criteria (UAC) & Technical Acceptance Criteria (TAC)

### User Acceptance Criteria (UAC)
- **UAC-13.1**: By default (`"peer_aggregation": "median"` or omitted), ISCO and GISCO peer benchmarks use **median** aggregation and display `ISCO Peer Median` / `GISCO Peer Median`.
- **UAC-13.2**: Changing `"peer_aggregation"` in `visualization_mapping.json` to `"mean"`, `"min"`, or `"max"` updates the computed peer cohort curves without code changes.

### Technical Acceptance Criteria (TAC)
- **TAC-13.1**: `BenchmarkService.compute_aggregate(cohort_values, strategy="median", ...)` supports `"median"`, `"mean"`, `"min"`, `"max"`, enforces `N >= 3` anonymity gating, and filters `current_org_id` when `exclude_current_member=True`.
- **TAC-13.2**: Invalid or omitted `peer_aggregation` values safely fall back to `"median"` (or raise a clear `ValueError` in unit tests when explicitly testing `compute_aggregate`).
- **TAC-13.3**: Unit tests cover all 4 strategies (`median`, `mean`, `min`, `max`), `N < 3` suppression, and per-indicator override.

---

## 3. Verification
- `./dc.sh exec backend ./test.sh` (≥ 80% coverage, 0 `flake8` errors)
- `./dc.sh exec -e CI=true frontend yarn test --watchAll=false src/pages/member-dashboard/`
- `./dc.sh exec frontend yarn lint`

---

## 4. Vibe Coding Estimation ⏱️

| Task ID | Description | Vibe Coding (Dev) | Automated Testing | QA & Review | Total Est. |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **TASK-13.1** | Add `"peer_aggregation": "median"` to `visualization_mapping.json` & `BenchmarkService` strategy map | 25m | 20m | 10m | **55m** |
| **TASK-13.2** | Expose `peer_aggregation` on `IndividualDashboardResponse` & dynamic UI label fallback | 20m | 15m | 10m | **45m** |
| **TASK-13.3** | Update `VISUALIZATION_DASHBOARD.md` & run full test suites | 15m | 15m | 10m | **40m** |
| **TOTAL** | | **1h 00m** | **50m** | **30m** | **2h 20m** |
