// printableScorecardCalc — extracted computed values for PrintableScorecard
// so the component file stays focused on layout.
import type { ClinicianProfile, MonthlyVisitLog } from "@/lib/calculations";
import { getProrationStartDate } from "@/lib/calculations";
import { avgVisitsPerWeek, weeklyAppointmentsAvg } from "@/lib/avgVisits";

export interface PrintableCalc {
  asOfDate: Date;
  rampUpStart: Date;
  hasRampPeriod: boolean;
  avgFullYear: number;
  avgSinceRampUp: number;
  weeklyAppts: number;
  weeklyApptsSinceRampUp: number;
  requiredPace: number;
  paceNeeded: number;
  diffPerWeek: number;
  isBehind: boolean;
  isAhead: boolean;
  totalDiff: number;
}

export function computePrintableCalc(
  profile: ClinicianProfile,
  stats: ReturnType<typeof import("@/lib/calculations").getClinicianStats>,
  clinicianLogs: MonthlyVisitLog[],
  fyBounds: { startDate: Date; endDate: Date },
  reportEndDate: Date | null,
  currentDate: Date,
): PrintableCalc {
  const asOfDate = (() => {
    let d: Date;
    if (reportEndDate && !isNaN(reportEndDate.getTime())) {
      d = new Date(reportEndDate);
    } else {
      d = new Date(currentDate.getFullYear(), currentDate.getMonth(), 0);
    }
    const now = new Date();
    if (d.getTime() > now.getTime()) d = new Date(now);
    return d;
  })();

  const rampUpStart = getProrationStartDate(profile, currentDate);
  const hasRampPeriod = rampUpStart.getTime() > fyBounds.startDate.getTime();
  const avgFullYear = avgVisitsPerWeek(
    clinicianLogs,
    fyBounds.startDate,
    asOfDate,
  );
  const avgSinceRampUp = avgVisitsPerWeek(clinicianLogs, rampUpStart, asOfDate);
  const weeklyAppts = weeklyAppointmentsAvg(
    clinicianLogs,
    fyBounds.startDate,
    asOfDate,
  );
  const weeklyApptsSinceRampUp = hasRampPeriod
    ? weeklyAppointmentsAvg(clinicianLogs, rampUpStart, asOfDate)
    : weeklyAppts;

  const requiredPace = (stats.effectiveReq || 0) / 48;
  const paceNeeded = stats.visitsPerWeekNeeded || 0;
  const diffPerWeek = paceNeeded - requiredPace;
  const isBehind = diffPerWeek > 0;
  const isAhead = diffPerWeek < 0;
  const totalDiff = diffPerWeek * (stats.weeksRemaining || 0);

  return {
    asOfDate,
    rampUpStart,
    hasRampPeriod,
    avgFullYear,
    avgSinceRampUp,
    weeklyAppts,
    weeklyApptsSinceRampUp,
    requiredPace,
    paceNeeded,
    diffPerWeek,
    isBehind,
    isAhead,
    totalDiff,
  };
}
