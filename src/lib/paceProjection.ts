// Pace projection helper — recomputes the pace (visits/week needed,
// deficit/surplus) using two windows:
//
//   • Visits-per-week NEEDED: visits remaining ÷ weeks through Dec 30.
//     Clinicians get until end of year to hit their number.
//   • Total deficit/surplus: diff per week × weeks through Nov 30 (the
//     48-week working year). December is a "free month" for the snapshot.
//
// Earned visits count the FULL fiscal year (all visits earned this year)
// toward the goal, but the requirement stays PRORATED from the end of the
// ramp-up period through Nov 30 (NOT Jan 1 — proration starts when ramp-up
// ends: April 1 for established employees, probation start for new hires).
// Applied on top of getClinicianStats, which still uses the full fiscal
// year (Dec 31) for its internal weeksRemaining.
import type {
  ClinicianProfile,
  GlobalSettings,
  MonthlyVisitLog,
} from "./calculations";
import { getProratedRequirement, getTotalEarned } from "./calculations";
import { getPaceWeeksRemaining, getPtoWeeksRemaining } from "./ptoWeeks";

export interface PaceProjection {
  visitsPerWeekNeeded: number; // visitsRemaining ÷ weeks through Dec 30
  weeksRemaining: number; // weeks through Nov 30 (deficit/surplus window)
  weeksForPace: number; // weeks through Dec 30 (pace-needed window)
  requiredPace: number;
  diffPerWeek: number;
  totalDiff: number; // diffPerWeek × weeks through Nov 30
  isBehind: boolean;
  isAhead: boolean;
}

export function computePaceProjection(
  profile: ClinicianProfile,
  logs: MonthlyVisitLog[],
  currentDate: Date,
  settings: GlobalSettings,
  asOfDate: Date | null,
): PaceProjection {
  const proratedReq = getProratedRequirement(profile, currentDate, settings);
  // Visits Remaining card value = prorated requirement − total earned (full FY).
  // Must match the "Visits Remaining" card on the scorecard so the pace
  // (Visits per Week Needed = Visits Remaining ÷ Weeks Left) is consistent.
  const earned = getTotalEarned(logs, profile, currentDate);
  const visitsRemaining = Math.max(0, proratedReq - earned);
  // "Visits per Week Needed" = Visits Remaining card ÷ Weeks Left card (Nov 30).
  const weeksForPace = getPtoWeeksRemaining(currentDate, profile, asOfDate);
  // Deficit/surplus is projected through Nov 30 (48-week working year).
  const weeksForDeficit = getPaceWeeksRemaining(currentDate, profile, asOfDate);
  const visitsPerWeekNeeded =
    weeksForPace > 0 ? visitsRemaining / weeksForPace : 0;
  const effectiveReq =
    (settings.standardRequirement || 1014) - (profile.exemptHours || 0) * 48;
  const requiredPace = Math.max(0, effectiveReq) / 48;
  const diffPerWeek = visitsPerWeekNeeded - requiredPace;
  const isBehind = diffPerWeek > 0;
  const isAhead = diffPerWeek < 0;
  const totalDiff = diffPerWeek * weeksForDeficit;
  return {
    visitsPerWeekNeeded,
    weeksRemaining: weeksForDeficit,
    weeksForPace,
    requiredPace,
    diffPerWeek,
    totalDiff,
    isBehind,
    isAhead,
  };
}

// Derive a display status from the pace projection so the badge matches the
// card math (instead of the legacy getClinicianStats status, which uses
// earned-since-proration + Dec 31 weeks and can disagree with the projection).
// Mirrors the projectedStatus logic in StatusPaceCard / DeficitSurplusPage.
export function getProjectedStatus(
  profile: ClinicianProfile,
  logs: MonthlyVisitLog[],
  currentDate: Date,
  settings: GlobalSettings,
  asOfDate: Date | null,
  legacyStatus: string,
): string {
  const isPartTime = profile.employmentType === "Part-Time";
  if (isPartTime) return legacyStatus;
  if (legacyStatus === "Inactive") return "Inactive";
  if (legacyStatus === "Onboarding") return "Onboarding";
  const pace = computePaceProjection(
    profile,
    logs,
    currentDate,
    settings,
    asOfDate,
  );
  // Full-timers are only "On Pace" or "Behind" — never "Requirement Met".
  // (Requirement Met is reserved for part-timers, handled above via legacyStatus.)
  return pace.visitsPerWeekNeeded > pace.requiredPace ? "Behind" : "On Pace";
}
