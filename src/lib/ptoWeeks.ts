// PTO surplus/deficit is evaluated through Nov 30 (the 48-week working year),
// even though visits continue to count through December for accrual. This
// mirrors getWeeksRemaining but uses Nov 30 as the period end instead of Dec 31.
//
// Pace (deficit/surplus, visits/week needed) splits into two windows:
//   • Visits-per-week NEEDED is divided by weeks through Dec 30 — clinicians
//     get until end of year to hit their number.
//   • Total deficit/surplus is projected only through Nov 30 — the 48-week
//     working year. December is a "free month" for the deficit snapshot.
import { differenceInDays, isBefore, isAfter } from "date-fns";
import { getProrationStartDate } from "./calculations";
import type { ClinicianProfile } from "./calculations";

// Generic helper: weeks from the as-of date to (year, endMonth, endDay).
function weeksRemainingThrough(
  currentDate: Date,
  endMonth: number, // 0-indexed
  endDay: number,
  profile?: ClinicianProfile,
  asOfDate?: Date | null,
): number {
  const year = currentDate.getFullYear();
  const endDate = new Date(year, endMonth, endDay);
  let today: Date;
  if (asOfDate && !isNaN(asOfDate.getTime())) {
    today = new Date(asOfDate);
  } else {
    // Last day of the previous month
    today = new Date(currentDate.getFullYear(), currentDate.getMonth(), 0);
  }
  // Clamp: as-of date can never be later than today
  const realNow = new Date();
  if (today.getTime() > realNow.getTime()) today = new Date(realNow);

  if (profile) {
    const prorationStartDate = getProrationStartDate(profile, currentDate);
    if (isBefore(today, prorationStartDate)) today = prorationStartDate;
  }

  if (isAfter(today, endDate)) return 0;
  return differenceInDays(endDate, today) / 7;
}

export function getPtoWeeksRemaining(
  currentDate: Date,
  profile?: ClinicianProfile,
  asOfDate?: Date | null,
): number {
  return weeksRemainingThrough(currentDate, 10, 30, profile, asOfDate); // Nov 30
}

// Pace weeks remaining (deficit/surplus window) — weeks through Nov 30.
// December is a free month: visits count through Dec 31, but the
// deficit/surplus projection only runs through Nov 30.
export function getPaceWeeksRemaining(
  currentDate: Date,
  profile?: ClinicianProfile,
  asOfDate?: Date | null,
): number {
  return weeksRemainingThrough(currentDate, 10, 30, profile, asOfDate); // Nov 30
}

// Weeks through Dec 30 — used to divide "visits remaining" so the per-week
// pace needed reflects having until end of year to hit the number. Distinct
// from getPaceWeeksRemaining (Nov 30), which is the deficit/surplus window.
export function getPaceWeeksThroughDec30(
  currentDate: Date,
  profile?: ClinicianProfile,
  asOfDate?: Date | null,
): number {
  return weeksRemainingThrough(currentDate, 11, 30, profile, asOfDate); // Dec 30
}
