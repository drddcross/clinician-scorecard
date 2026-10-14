// avgVisitsPerWeek — shared helper used by the clinician scorecard and demo
// pages to compute a clinician's average visits per week since the fiscal
// year start.
import type { MonthlyVisitLog } from "@/lib/calculations";
import { differenceInCalendarDays } from "date-fns";

export function avgVisitsPerWeek(
  clinicianLogs: MonthlyVisitLog[],
  startDate: Date,
  asOfDate: Date,
): number {
  const startMonth = startDate.getMonth();
  const startYear = startDate.getFullYear();
  let totalVisits = 0;
  for (const log of clinicianLogs) {
    const isAfterStart =
      log.year > startYear ||
      (log.year === startYear && log.month >= startMonth);
    if (isAfterStart) {
      totalVisits += log.show;
    }
  }
  const days = differenceInCalendarDays(asOfDate, startDate);
  const weeksElapsed = Math.max(1, days / 7);
  return totalVisits / weeksElapsed;
}

// weeklyAppointmentsAvg — total visits of ALL statuses (show + noShow + cancel
// + lCancel + cCancel) across uploaded attendance reports, divided by the
// number of weeks from the start of the fiscal year until the latest report
// end date (the "as of" date). This reflects the actual weekly appointment
// volume the clinician carried.
export function weeklyAppointmentsAvg(
  clinicianLogs: MonthlyVisitLog[],
  startDate: Date,
  asOfDate: Date,
): number {
  const startMonth = startDate.getMonth();
  const startYear = startDate.getFullYear();
  let totalVisits = 0;
  for (const log of clinicianLogs) {
    const isAfterStart =
      log.year > startYear ||
      (log.year === startYear && log.month >= startMonth);
    if (isAfterStart) {
      totalVisits +=
        (log.show || 0) +
        (log.noShow || 0) +
        (log.cancel || 0) +
        (log.lCancel || 0) +
        (log.cCancel || 0);
    }
  }
  const days = differenceInCalendarDays(asOfDate, startDate);
  const weeksElapsed = Math.max(1, days / 7);
  return totalVisits / weeksElapsed;
}
