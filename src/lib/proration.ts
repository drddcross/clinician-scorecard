// Proration logic extracted into a focused module so calculations.ts stays
// maintainable. All functions here are re-exported from calculations.ts.
import {
  differenceInDays,
  addMonths,
  addDays,
  isBefore,
  isAfter,
  startOfDay,
} from "date-fns";
import type { ClinicianProfile, GlobalSettings } from "./calculations";
import {
  getCurrentFiscalYearBounds,
  getEffectiveRequirement,
} from "./calculations";

// Helper: For new hires, the proration start date is exactly 3 calendar months
// after their hire date, on the same day of the month.
export function getProbationStartDate(hireDate: Date): Date {
  return addMonths(hireDate, 3);
}

// Helper: Get the proration start date for a clinician.
// Established employees (hired before the fiscal year) count from Jan 1 — no ramp-up.
// Only NEW employees get a ramp-up: they count from their probation start date
// (exactly 3 calendar months after their hire date).
export function getProrationStartDate(
  profile: ClinicianProfile,
  currentDate: Date = new Date(),
): Date {
  const { startDate } = getCurrentFiscalYearBounds(currentDate);
  const hireDate = startOfDay(profile.hireDate);

  // Established employee (hired before this FY): ramp-up is Jan–Mar,
  // so proration (counting) starts April 1.
  if (isBefore(hireDate, startDate)) {
    return new Date(currentDate.getFullYear(), 3, 1); // April 1
  }

  // New hire (including part-timers hired mid-year): count from probation start.
  return getProbationStartDate(hireDate);
}

// Prorated requirement — proration starts at the END of the ramp-up period
// (April 1 for established employees, probation start for new hires), NOT Jan 1.
// December is a FREE month — the working year ends Nov 30 (48 weeks).
// Visits still COUNT through Dec 31 for accrual, but the requirement is
// prorated from the ramp-up end through Nov 30 so it matches the pace
// projection window (which also ends Nov 30). Without this, the requirement
// would include ~31 days of December that the clinician gets zero December
// weeks to earn, inflating the "visits per week needed."
//
// The weekly release (exempt hours) is applied to the PRORATED weeks — the
// number of working weeks the clinician actually counts (ramp-up end → Nov 30)
// — rather than the full 48-week year. So a 5 hr/week release for someone who
// only counts 29 prorated weeks reduces 5 × 29 visits, not 5 × 48.
//
// Uses a day-based fraction (days from ramp-up end to Nov 30 ÷ total days
// Jan 1 – Nov 30) instead of weeks/52, which caused a ~0.3% overshoot that
// inflated established employees' requirements above the annual target.
export function getProratedRequirement(
  profile: ClinicianProfile,
  currentDate: Date = new Date(),
  settings: GlobalSettings,
): number {
  let baseRequirement = settings.standardRequirement;
  if (profile.employmentType === "Part-Time") {
    baseRequirement = settings.partTimeRequirement;
  }
  const exemptHours = profile.exemptHours || 0;

  const { startDate, endDate } = getCurrentFiscalYearBounds(currentDate);
  const hireDate = startOfDay(profile.hireDate);

  if (isAfter(hireDate, endDate)) {
    return 0; // Hired after FY ends
  }

  const prorationStartDate = getProrationStartDate(profile, currentDate);

  // The working year ends Nov 30 — December is a free month.
  const workingYearEnd = new Date(currentDate.getFullYear(), 10, 30); // Nov 30

  if (isAfter(prorationStartDate, workingYearEnd)) {
    return 0;
  }

  // Day-based proration fraction over the working year, capped at 100%.
  const daysInWorkingYear = differenceInDays(workingYearEnd, startDate) + 1;
  const daysRemaining =
    differenceInDays(workingYearEnd, prorationStartDate) + 1;
  const fraction = Math.min(1, daysRemaining / daysInWorkingYear);

  // Prorate the BASE requirement (before release) over the working year.
  const proratedBase = baseRequirement * fraction;
  // Apply the weekly release to the PRORATED weeks the clinician counts.
  const proratedWeeks = daysRemaining / 7;
  const releaseReduction = exemptHours * proratedWeeks;

  return Math.round(Math.max(0, proratedBase - releaseReduction));
}

// Ramp-up end date: only new employees have a ramp-up period.
// Established employees (hired before this FY) have NO ramp-up.
export function getRampUpEndDate(
  profile: ClinicianProfile,
  currentDate: Date = new Date(),
): Date {
  const { startDate } = getCurrentFiscalYearBounds(currentDate);
  const hireDate = startOfDay(profile.hireDate);

  // Established employee (hired before this FY): ramp-up is Jan–Mar,
  // so ramp-up ends March 31 (the day before April 1).
  if (isBefore(hireDate, startDate)) {
    return new Date(currentDate.getFullYear(), 2, 31); // March 31
  }

  // New hire: ramp-up ends the day before probation start (3 months after hire).
  const probStart = getProbationStartDate(hireDate);
  return addDays(probStart, -1);
}
