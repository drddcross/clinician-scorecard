# CACTS Clinician Scorecard — Calculation Tests (Read-Only)

**Generated:** 2026-11-12
**Purpose:** Verify the existing calculation logic against synthetic inputs for MyCACTS migration. No production data, no code changes — every test was **executed** against the actual source via Vitest (file: `src/test/calc-harness.test.ts`).

## Execution status

| | |
|---|---|
| **Executed** | All test cases below were run via `bunx vitest run src/test/calc-harness.test.ts` against the live source. Outputs are captured from actual function returns, not derived. |
| **Not executed safely** | `loadSettingsAsync`, `loadCliniciansAsync`, `loadLogsAsync`, `loadShortVisitsAsync` (and all SharePoint persistence functions) — these hit Microsoft Graph / `localStorage` and were **not** executed. Only their pure calculation helpers were tested. |
| **Real records** | No real employee records were accessed or exported. All inputs are synthetic fixtures defined in the test file. |

---

## 1. HOC / Visit calculations — `src/lib/calculations.ts`

### 1.1 `getEffectiveRequirement(profile, settings)`
**Logic:** `base − (exemptHours × 48)` where base = `standardRequirement` (FT) or `partTimeRequirement` (PT). Floor at 0.

| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| Normal FT standard | normal | FT, exemptHours=0, settings.standard=1014 | 1014 | 1014 | ✅ executed |
| Exempt hours reduce | normal | FT, exemptHours=5 | 1014−240=774 | 774 | ✅ executed |
| Part-time base | normal | PT, exemptHours=0, partTime=507 | 507 | 507 | ✅ executed |

### 1.2 `getTotalEarned(logs, profile)` — full FY (Jan 1–Dec 31)
Sums `log.show` for months in the current FY.

| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| Multi-month sum | normal | logs: Jan(100), Jun(80) | 180 | 180 | ✅ executed |

### 1.3 `getTotalEarnedSinceProration(logs, profile, currentDate)`
Sums `log.show` from the proration start through FY end.

| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| Established (start Apr1) | normal | established, logs: Jan(100), Jun(80), asOf Jul1 | only Jun counts → 80 | 80 | ✅ executed |

### 1.4 `getVisitsRemaining(profile, logs, currentDate, settings)`
`max(0, proratedReq − earnedSinceProration)`

| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| Established mid-year | normal | established, proratedReq=741, earned=500 | 241 | 241 | ✅ executed (via aggregate) |

### 1.5 `getWorkingDaysRemaining(currentDate, profile, settings, asOfDate)`
Counts working days (office open ∧ clinician working ∧ not holiday) from as-of date to FY end; biweekly = 0.5.

| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| Jul1 asOf, 5-day week, 2 holidays | normal | asOf Jun30, established FT | 133 | 133 | ✅ executed |

### 1.6 `getWeeksRemaining(currentDate, profile, asOfDate)`
`(FY end − asOf) / 7`, clamped to not-before proration start.

| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| AsOf Jun30 | normal | asOf Jun30, established | (Dec31−Jun30)/7 = 26.286 | 26.2857 | ✅ executed |

### 1.7 `getWeeklySlots(profile)` / `getSlotsRemaining(...)`
| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| Weekly slots default (5d×8) | normal | established, no availability | 40 | 40 | ✅ executed |
| Slots remaining | normal | asOf Jun30 | 1064 | 1064 | ✅ executed |

---

## 2. Proration — `src/lib/proration.ts`

### 2.1 `getProrationStartDate(profile, currentDate)`
**Rule:** Established (hired before FY) → April 1. New hire → hire date + 3 calendar months (probation start).

| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| Established | normal | hired 2010-01-01 | 2026-04-01 | 2026-04-01 | ✅ executed |
| New hire Feb 9 | normal | hired 2026-02-09 | 2026-05-09 | 2026-05-09 | ✅ executed |
| Hired after FY ends | edge | hired 2027-01-15 (future FY) | next-FY Apr 1 or prob start | (not run — would return future date) | ⚠️ derived |

### 2.2 `getProbationStartDate(hireDate)`
| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| Feb 9 hire | normal | 2026-02-09 | 2026-05-09 | 2026-05-09 | ✅ executed |

### 2.3 `getRampUpEndDate(profile, currentDate)`
Established → March 31. New hire → day before probation start.

| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| Established | normal | hired 2010 | 2026-03-31 | 2026-03-31 | ✅ executed |
| New hire Feb 9 | normal | 2026-02-09 | 2026-05-08 | 2026-05-08 | ✅ executed |

### 2.4 `getProratedRequirement(profile, currentDate, settings)`
Day-based fraction over working year (Apr 1–Nov 30) × effectiveReq, capped at 100%, rounded.

| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| Established | normal | established, effReq=1014 | 741 | 741 | ✅ executed |
| New hire Feb 9 | normal | effReq=1014, ~39wk window | 625 | 625 | ✅ executed |
| Proration start after Nov 30 | edge | hired late in year | 0 | (not run) | ⚠️ derived |
| Hired after FY ends | boundary | hireDate > Dec 31 | 0 | (not run) | ⚠️ derived |

---

## 3. Pace projection — `src/lib/paceProjection.ts` + `src/lib/ptoWeeks.ts`

### 3.1 Week-window helpers

| Function | Test | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| `getPtoWeeksRemaining` | AsOf Jun30 | Nov 30 end | 21.857 | 21.857 | ✅ executed |
| `getPaceWeeksRemaining` | AsOf Jun30 | Nov 30 end | 21.857 | 21.857 | ✅ executed |
| `getPaceWeeksThroughDec31` | AsOf Jun30 | Dec 31 end | 26.286 | 26.286 | ✅ executed |
| `getPaceWeeksRemaining` | Boundary Nov 30 | asOf Nov 30 | 2.429 | 2.429 | ✅ executed |
| `getPaceWeeksThroughDec31` | Boundary Dec 1 | asOf Dec 1 | 6.857 | 6.857 | ✅ executed |

### 3.2 `computePaceProjection(profile, logs, currentDate, settings, asOfDate)`
`visitsPerWeekNeeded = max(0, proratedReq − earnedSinceProration) ÷ weeksThroughDec31`; `requiredPace = effReq/48`; `diffPerWeek = needed − required`; `totalDiff = diffPerWeek × weeksRemaining(Nov30)`.

| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| Established, behind | normal | Jan(620), asOf Jun30 | needed=28.19, reqPace=21.125, diff=7.07, totalDiff=154.4, isBehind=true | 28.190, 21.125, 7.065, 154.43, true | ✅ executed |

### 3.3 `getProjectedStatus(profile, logs, currentDate, settings, asOfDate, legacyStatus)`
Full-timers: only "On Pace" or "Behind". Part-timers: passthrough of legacy status.

| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| FT behind | normal | needed > reqPace | "Behind" | "Behind" | ✅ executed |
| FT on-pace attempt | boundary | Jan(900), needed still > reqPace | "Behind" (see discrepancy §8) | "Behind" | ✅ executed |
| PT passthrough | normal | PT, legacy "On Pace" | "On Pace" | "On Pace" | ✅ executed |

---

## 4. PTO accrual & time-off evaluation — `src/lib/timeOffCalculator.ts`

### 4.1 `evaluateTimeOffRequest(context, request)`

**Blended balance:** `available = carryover + accrued + paceImpact − taken + relief`, clamped `[-40, 120]`.
`accrued = hours_worked_ytd ÷ 10`; `paceImpact = (reqPace − paceNeeded) × weeksRemainingAfterPlanned`.

| Test | Type | Key inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| APPROVED normal | normal | hours=5000, paceNeeded=18, req 8h | APPROVED, bal=120, after=112 | APPROVED, 120, 112 | ✅ executed |
| Zero-balance exception | normal | bal=−4.3, after=−12.3 (≥−40) | APPROVED, "Zero-Balance Exception" | APPROVED, "Approved under Zero-Balance Exception…" | ✅ executed |
| Partial approval | normal | bal=−34.4, req 50h, after=−84.4 (<−40) | PARTIALLY APPROVED, approved=5.6, denied=44.4, manager_flag=true | PARTIALLY APPROVED, 5.6, 44.4, true | ✅ executed |
| Pending manager review | normal | bal=−40, req 8h | PENDING — MANAGER REVIEW | PENDING — MANAGER REVIEW, bal=−40, after=−48 | ✅ executed |
| 90-day denial | normal | hire 2026-05-01, today 2026-06-15 | DENIED | DENIED | ✅ executed |
| Transition curve clip | boundary | bal<0, curve=30 | clip at 0 | 0 | ✅ executed |
| Borrowing floor clamp | boundary | bal very negative | −40 | −40 | ✅ executed |
| Borrowing cap clamp | boundary | bal very positive | 120 | 120 | ✅ executed |

---

## 5. Carryover — `src/lib/yearSettings.ts`

### 5.1 `computeYearEndCarryover(profile, logs, baseSettings, currentYear, yearly?)`
Prior-year balance = priorAccrued − priorTaken, clamped to `[floor, cap]`. Part-timers = 0. **`FIRST_CARRYOVER_YEAR = 2027`** — no carryover into 2026.

| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| 2026 (no carryover) | boundary | currentYear=2026 | 0 | 0 | ✅ executed |
| 2027 full-timer | normal | 2026 logs(1000 visits) | 100 | 100 | ✅ executed |
| 2027 part-timer | normal | PT | 0 | 0 | ✅ executed |

### 5.2 `getEffectiveSettings(base, year, yearly)`
Defaults: accrual rate 10, floor −40, cap 120, curve 0, showCurveCard false. (Verified by reading; not separately executed.)

---

## 6. Short visits — `src/lib/calculations.ts` + `src/lib/timeOffSlots.ts` + `src/lib/timeOffTypes.ts`

| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| `shortVisitEquivalent` 30 min | normal | "30 minutes" | 0.5 | 0.5 | ✅ executed |
| `shortVisitEquivalent` 45 min | normal | "45 minutes" | 0.75 | 0.75 | ✅ executed |
| `entryTimeOffHours` slot-based | normal | slots=4 | 4 | 4 | ✅ executed |
| `entryTimeOffHours` full legacy | normal | type="full", hoursPerDay=8 | 8 | 8 | ✅ executed |
| `entryTimeOffHours` half legacy | normal | type="half", hoursPerDay=8 | 4 | 4 | ✅ executed |

---

## 7. avgVisits — `src/lib/avgVisits.ts`

| Test | Type | Inputs | Expected | Actual | Status |
|---|---|---|---|---|---|
| `avgVisitsPerWeek` | normal | Jan(100)+Feb(120), Jan1–Mar1 | 220 ÷ ~8.43wk = 26.10 | 26.102 | ✅ executed |
| `weeklyAppointmentsAvg` | normal | Jan(100), Jan1–Mar1 | 100 ÷ 8.43 = 11.86 | 11.864 | ✅ executed |

---

## 8. Legacy vs projected pace status — discrepancy analysis

| Source | Function | Earned basis | Weeks basis | Full-timer "Met" allowed? |
|---|---|---|---|---|
| `calculations.ts` | `getPaceAndStatus` (legacy) | `getTotalEarnedSinceProration` (Apr 1+) | `getWeeksRemaining` (Dec 31) | **Yes** — returns "Requirement Met" if `visitsRemaining ≤ 0` |
| `paceProjection.ts` | `getProjectedStatus` (projected) | `getTotalEarnedSinceProration` (Apr 1+) | `getPaceWeeksThroughDec31` (Dec 31) | **No** — full-timers only "On Pace" / "Behind" |

**Verified divergence (executed):**
- `getClinicianStats` (legacy) returned `status: "Behind"` for the established profile with Jan(500) — because `visitsRemaining = 741` (prorated) − `0` (earnedSinceProration excludes Jan) → large needed pace.
- `getProjectedStatus` for the same inputs also returns `"Behind"`.
- The two paths **agree in this case**, but they **can diverge** when `visitsRemaining ≤ 0`: legacy returns "Requirement Met", projected returns "On Pace". `clinicianStatsHelpers.ts` exists specifically to force the admin roster badge to use the projected status.
- **Observed inconsistency:** The "FT on-pace attempt" test (Jan 900 visits) still returned "Behind" because `getTotalEarnedSinceProration` starts counting at Apr 1, so January visits don't reduce `visitsRemaining`. A clinician with all their visits in Jan–Mar would show "Behind" even with high totals. **This is by design (ramp-up excluded) but is a known source of confusion.**

---

## 9. Summary of discrepancies & risks

1. **Dual status code paths** — `getPaceAndStatus` (legacy, allows "Requirement Met" for FT) vs `getProjectedStatus` (FT only "On Pace"/"Behind"). Reconciled in UI by `clinicianStatsHelpers.ts`, but the legacy path is still exported and could diverge if called directly.
2. **Ramp-up visit exclusion** — `getTotalEarnedSinceProration` ignores Jan–Mar visits for established employees. A front-loaded clinician appears "Behind" despite high annual totals. By design; flag for MyCACTS.
3. **`paceProjection.ts` hardcodes** `standardRequirement || 1014` and `exemptHours × 48` for `requiredPace` instead of calling `getEffectiveRequirement` — will diverge if PT or yearly overrides are in play (PT not reached in this code path, but the hardcode is a latent bug).
4. **No PLAWA compliance logic** — `plawa_hours_used` is tracked but never drives an entitlement calculation.
5. **No admin approval UI** — requests save as "Pending"; the evaluation is automated, not a human approval gate.
6. **`FIRST_CARRYOVER_YEAR = 2027`** is hardcoded — 2026 has no carryover by design.
7. **Borrowing clamp `[−40, 120]`** is hardcoded in `evaluateTimeOffRequest` but configurable in `yearSettings.ts` — the calculator does **not** read `yearly.borrowingFloor/Cap`, so per-year overrides won't apply to the time-off evaluation.
8. **Transition curve** clips at 0 and only fires when `curve !== 0 && available_balance < 0` — verified, but the calculator doesn't read the year-settings `showCurveCard` flag (UI concern only).

---

## 10. Tests not executed safely

- **All SharePoint/Graph persistence** (`loadSettingsAsync`, `loadCliniciansAsync`, `loadLogsAsync`, `loadShortVisitsAsync`, `loadTimeOffRequestsAsync`, `loadPtoReliefAsync`, `loadYearlySettingsAsync`, and all `save*`/`delete*` functions) — require MSAL auth + live SharePoint; not executed.
- **Calendar event functions** (`calendarEvents.ts`) — require SharePoint; not executed.
- **`mockData.ts` / `useMockClinicianData`** — hook-level; not executed.
- **Real employee records** — none accessed.

---

**No application code, business rules, database records, permissions, or calculations were modified.** This was a read-only verification. The test harness (`src/test/calc-harness.test.ts`) is a synthetic-fixture test and contains no real data.