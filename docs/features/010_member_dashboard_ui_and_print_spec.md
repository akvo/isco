# Feature Specification: Member Dashboard UI Adjustments & Print/Export Controls

> **Document Type**: Feature Specification (Phase 0: Planning & Estimation)  
> **Feature Number**: `010`  
> **Feature Name**: `member_dashboard_ui_and_print`  
> **Status**: `Implemented` ([#706](https://github.com/akvo/isco/issues/706) on `feature/706-member-dashboard-ui-and-print`)  
> **Base Branch**: `epic/685-epic-member-dashboard` (can proceed in parallel without waiting for Spec `009`)  
> **Scope**: Member Reporting Back Dashboard (`/dashboard`)  
> **Reference Docs**: [MemberDashboardPage.jsx](/frontend/src/pages/member-dashboard/MemberDashboardPage.jsx), [IndicatorLineChartCard.jsx](/frontend/src/pages/member-dashboard/IndicatorLineChartCard.jsx), [MemberFeedbackBanner.jsx](/frontend/src/pages/member-dashboard/MemberFeedbackBanner.jsx), [ui-text.js](/frontend/src/static/ui-text.js)

---

## 1. Overview & 5W1H

- **Who**: Authenticated ISCO Members (`member_user`, `member_admin`) and Secretariat Admins (`secretariat_admin`).
- **What**: Refine the Member Dashboard UI per stakeholder review:
  1. **Chart Legend**: Rename `GISCO Average` → `GISCO Peer Average` (and update `ui-text.js` translations).
  2. **Collapsible Chart Groups**: Make each challenge section independently collapsible (unlinked state per challenge).
  3. **Feedback Summary Banner**: Hide the year selector pills (show only the latest year summary) and hide the **Download Feedback Template** button.
  4. **Peer Group Selector**: Hide the peer group option selector dropdown.
  5. **Chart Toolbox (`akvo-charts`)**: Enable default `akvo-charts` toolbox functions (`saveAsImage`, `dataView`, etc.) in `rawConfig.toolbox`.
  6. **Print to PDF**: Add a **Print** button using native `window.print()` with `@media print` CSS.
- **Where**:
  - `/frontend/src/pages/member-dashboard/MemberDashboardPage.jsx`
  - `/frontend/src/pages/member-dashboard/IndicatorLineChartCard.jsx`
  - `/frontend/src/pages/member-dashboard/MemberFeedbackBanner.jsx`
  - `/frontend/src/pages/member-dashboard/styles.scss`
  - `/frontend/src/static/ui-text.js`
  - `/backend/source/config/visualization_mapping.json` (`"enable_peer_group_filter": false` if controlled via flag)
- **When**: Before temporary staging deployment (Task 3).
- **Why**: Aligns dashboard presentation, exportability, and print-readiness with stakeholder feedback.

---

## 2. Frontend & Print Architecture

1. **Collapsible Challenge Sections**:
   - Use Ant Design `<Collapse>` (or local `collapsedChallenges` state map keyed by `challenge.id`, all expanded by default) so each challenge toggles independently.
2. **Chart Toolbox (`akvo-charts`)**:
   - Add `toolbox: { show: true, feature: { saveAsImage: { show: true }, dataView: { show: true, readOnly: true } } }` to `rawConfig` in `IndicatorLineChartCard.jsx`.
3. **Native Print (`@media print`)**:
   - Add a **Print / Save as PDF** `<Button>` in the dashboard header calling `window.print()`.
   - Add `@media print` rules in `styles.scss` to hide navigation header, print/admin buttons, and ensure clean page breaks (`break-inside: avoid` on `.indicator-card`).

---

## 3. User Acceptance Criteria (UAC) & Technical Acceptance Criteria (TAC)

### User Acceptance Criteria (UAC)
- **UAC-10.1**: Chart legend displays `GISCO Peer Average` (and localized equivalents in `ui-text.js`).
- **UAC-10.2**: Each of the 4 challenge sections can be collapsed/expanded independently without affecting other sections.
- **UAC-10.3**: Feedback banner shows only the latest year summary; year selector pills, **Download Feedback Template** button, and Peer Group selector dropdown are hidden.
- **UAC-10.4**: Every chart card exposes `akvo-charts` default toolbox actions (save as image, data table view).
- **UAC-10.5**: Clicking **Print / Save as PDF** opens the browser print dialog with a clean, readable layout.

### Technical Acceptance Criteria (TAC)
- **TAC-10.1**: `IndicatorLineChartCard.jsx` enables `rawConfig.toolbox` (`saveAsImage`, `dataView`).
- **TAC-10.2**: `styles.scss` defines `@media print` rules hiding navigation/action buttons and preventing mid-card page splits (`break-inside: avoid`).
- **TAC-10.3**: `./dc.sh exec -e CI=true frontend yarn test --watchAll=false` and `./dc.sh exec frontend yarn lint` pass with 0 errors.

---

## 4. Verification
- `./dc.sh exec -e CI=true frontend yarn test --watchAll=false`
- `./dc.sh exec frontend yarn lint`
- Manual check of `window.print()` PDF preview and `akvo-charts` toolbox actions.

---

## 4. Vibe Coding Estimation ⏱️

| Task ID | Description | Vibe Coding (Dev) | Automated Testing | QA & Review | Total Est. |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **TASK-10.1** | Update legend label (`GISCO Peer Average`) & hide peer group selector | 15m | 15m | 10m | **40m** |
| **TASK-10.2** | Hide feedback year pills & template download button in `MemberFeedbackBanner` | 15m | 15m | 10m | **40m** |
| **TASK-10.3** | Add independent collapsible challenge groups in `MemberDashboardPage` | 25m | 20m | 10m | **55m** |
| **TASK-10.4** | Enable `akvo-charts` default `toolbox` in `IndicatorLineChartCard` | 15m | 15m | 10m | **40m** |
| **TASK-10.5** | Add Print button (`window.print()`) & `@media print` CSS in `styles.scss` | 25m | 10m | 15m | **50m** |
| **TOTAL** | | **1h 35m** | **1h 15m** | **55m** | **3h 45m** |
