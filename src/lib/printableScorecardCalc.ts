// printableScorecardCalc — extracted computed values for PrintableScorecard
// so the component file stays focused on layout.
import type { ClinicianProfile, MonthlyVisitLog } from "@/lib/calculations";
import { getProrationStartDate } from "@/lib/calculations";
import { avgVisitsPerWeek, weeklyAppointmentsAvg } from "@/lib/avgVisits";
import { computePaceProjection } from "@/lib/paceProjection";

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
  settings?: any,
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

  // Pace is projected through Nov 30 (48-week working year). December is a
  // free month — visits count through Dec 31, but deficit/surplus only runs
  // through Nov 30.
  const pace = settings
    ? computePaceProjection(
        profile,
        clinicianLogs,
        currentDate,
        settings,
        reportEndDate,
      )
    : null;
  const requiredPace = pace
    ? pace.requiredPace
    : (stats.effectiveReq || 0) / 48;
  const paceNeeded = pace
    ? pace.visitsPerWeekNeeded
    : stats.visitsPerWeekNeeded || 0;
  const diffPerWeek = pace ? pace.diffPerWeek : paceNeeded - requiredPace;
  const isBehind = pace ? pace.isBehind : diffPerWeek > 0;
  const isAhead = pace ? pace.isAhead : diffPerWeek < 0;
  const totalDiff = pace
    ? pace.totalDiff
    : diffPerWeek * (stats.weeksRemaining || 0);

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
