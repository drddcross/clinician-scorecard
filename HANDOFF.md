# CACTS Clinician Scorecard — Chat History for Handoff

## App Overview
A clinician scorecard app (React + Vite + Tailwind + TypeScript) for CACTS Counseling. Frontend-only; data lives in SharePoint lists via Microsoft Graph (MSAL auth). Roles: Admin and Clinician (dual-role users supported). Tracks clinicians' visit pace, PTO balance, time-off requests, and attendance reports against an annual visit requirement.

---

## 1. Weeks Left / PTO Cutoff
- Changed the "Weeks Left" card to use a **Nov 30 cutoff** (`getPtoWeeksRemaining`) instead of Dec 31.
- Applied across the live scorecard, demo scorecard, and printable PDF.

## 2. Deficit & Surplus Page (new)
- Added a "Deficit & Surplus" link in the admin sidebar (between Monthly Summary and Calendar).
- New page (`DeficitSurplusPage.tsx`) showing every clinician's original pace, pace needed, per-week deficit/surplus, weeks remaining, and total projected deficit/surplus.
- Added an **analytics section**: average deficit/surplus (per week + total + net), pace averages (original vs needed, roster gap bar), and a distribution breakdown.
- Added a **Download CSV** button exporting the full clinician breakdown + all analytics summary metrics.

## 3. Pace Impact Fix
- Pace impact was multiplying the deficit by a hardcoded **10.1**. Fixed to multiply by the **number of weeks left**.

## 4. December "Free Month" Rule
- Clinicians have until **Dec 31** to hit their numbers, but pace is only counted through **Nov 30**. December is treated as a free month.
- "Visits per Week Needed" = Visits Remaining ÷ weeks through **Dec 31** (`getPaceWeeksThroughDec31`).
- Total deficit/surplus still projects through Nov 30.

## 5. Proration Logic
- Prorated requirement is calculated over the **working year (Jan 1 – Nov 30)**, not the full calendar year.
- Proration **starts at the end of the ramp-up period** for each clinician (`getProrationStartDate`):
  - Established employees (hired before this FY): counts from **April 1** (end of Jan–Mar ramp-up).
  - New hires: counts from their hire date + 3-month onboarding ramp-up.
- Weekly release (exempt hours) is applied to the **prorated weeks** the clinician actually counts, not the full 48-week year.

## 6. Visits Remaining & "Visits per Week Needed"
- "Visits Remaining" = Prorated Requirement − **Earned After Ramp-up** (`getTotalEarnedSinceProration`).
- "Visits per Week Needed" = Visits Remaining card ÷ Weeks Left card (through Dec 31).
- **Important lesson:** changes to the underlying calculation must flow through to all cards consistently. We had repeated issues where one card used a different earned number than the pace projection.

## 7. Status / On-Pace Logic
- "On Pace" status derives from the new pace projection (Visits per Week Needed ÷ Weeks Left through Nov 30).
- **Only part-timers can have a "Requirement Met" status.** Full-timers are either "On Pace" or "Behind."
- Fixed a mismatch where clinicians showed a surplus but were marked "behind pace."

## 8. Transition Year Curve (new)
- Admins can apply a **curve** (number of hours to relieve all clinicians) during a transition year.
- When applied, the negative balance is reduced by the curve amount, but **clipped at 0** — no one goes from a natural negative to a positive.
- Admins can toggle a **"Curve" card** to show on scorecards for the year.
- Wired through the data model (`yearSettings.ts`), calculator (`timeOffCalculator.ts`), hooks (`useClinicianData`, `useMockClinicianData`), and admin UI (`UpcomingYearSetup.tsx`).

## 9. Maintenance Mode (new)
- Added a maintenance page shown when admins are working on the site.
- Admins always bypass the gate (`useMaintenanceGate` short-circuits for admins) so they can still see/edit the site and turn it off.
- Toggle lives on a "Maintenance Mode" admin page (`MaintenanceAdminPage.tsx`) via `MaintenanceToggle.tsx`.

## 10. UI Source Export (for migration)
- Exported the verbatim source of ~40 files (shell, styles, dashboards, pages, sub-components) for porting the UI into a new project.
- Data layer (SharePoint/MSAL) will be swapped to a different backend; JSX/styles were provided verbatim.

## 11. MyCACTS Portal (REVERTED — was meant for another app)
- Briefly built a MyCACTS intranet portal layer (Super Admin role, Settings page, portal sidebar/dashboard). **Reverted** per your instruction — it was meant for a different app. All portal files deleted; routing restored to scorecard-only.

---

## Key Files Touched
- `src/lib/paceProjection.ts`, `proration.ts`, `ptoWeeks.ts`, `calculations.ts`, `yearSettings.ts`, `timeOffCalculator.ts`, `maintenance.ts`, `deficitSurplusCsv.ts`, `clinicianStatsHelpers.ts`
- `src/components/StatusPaceCard.tsx`, `PrintableScorecard.tsx`, `PrintablePaceSummary.tsx`, `UpcomingYearSetup.tsx`, `MaintenanceToggle.tsx`, `Sidebar.tsx`
- `src/pages/ClinicianDashboard.tsx`, `AdminDashboard.tsx`, `DeficitSurplusPage.tsx`, `DemoScorecard.tsx`, `MaintenanceAdminPage.tsx`, `MaintenancePage.tsx`
- `src/hooks/useClinicianData.ts`, `useMockClinicianData.ts`
- `src/App.tsx`, `src/main.tsx`

---

## Recurring Frustration / Process Note
- You expressed frustration that changes didn't consistently flow through to all relevant cards, and that I sometimes changed more than asked. Going forward: **change only what's explicitly requested**, and ensure a calculation change propagates to every card/screen that displays it.