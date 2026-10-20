// PTO surplus/deficit is evaluated through Nov 30 (the 48-week working year),
// even though visits continue to count through December for accrual. This
// mirrors getWeeksRemaining but uses Nov 30 as the period end instead of Dec 31.
//
// Pace (deficit/surplus, visits/week needed) is ALSO evaluated through Nov 30:
// December is a "free month" — visits still count toward the annual
// requirement through Dec 31, but the pace projection only runs through Nov 30.
// getPaceWeeksRemaining is the same calculation, exported separately for
// clarity at call sites.
import { differenceInDays, isBefore, isAfter } from "date-fns";
import { getProrationStartDate } from "./calculations";
import type { ClinicianProfile } from "./calculations";

function weeksRemainingThroughNov30(
  currentDate: Date,
  profile?: ClinicianProfile,
  asOfDate?: Date | null,
): number {
  const year = currentDate.getFullYear();
  const endDate = new Date(year, 10, 30); // Nov 30 (month index 10)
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
  return weeksRemainingThroughNov30(currentDate, profile, asOfDate);
}

// Pace weeks remaining — weeks through Nov 30. December is a free month:
// visits count through Dec 31, but pace is projected only through Nov 30.
export function getPaceWeeksRemaining(
  currentDate: Date,
  profile?: ClinicianProfile,
  asOfDate?: Date | null,
): number {
  return weeksRemainingThroughNov30(currentDate, profile, asOfDate);
}
