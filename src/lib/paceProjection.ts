// Pace projection helper — recomputes the pace (visits/week needed,
// deficit/surplus) using weeks remaining through Nov 30 (the 48-week
// working year). December is a "free month": visits still count toward
// the annual requirement through Dec 31, but the pace projection only
// runs through Nov 30.
//
// This is applied on top of getClinicianStats, which still uses the full
// fiscal year (Dec 31) for its internal weeksRemaining. We override the
// pace-related fields here so the scorecard and deficit/surplus page
// reflect the Nov 30 cutoff.
import type {
  ClinicianProfile,
  GlobalSettings,
  MonthlyVisitLog,
} from "./calculations";
import {
  getProratedRequirement,
  getTotalEarnedSinceProration,
} from "./calculations";
import { getPaceWeeksRemaining } from "./ptoWeeks";

export interface PaceProjection {
  visitsPerWeekNeeded: number;
  weeksRemaining: number;
  requiredPace: number;
  diffPerWeek: number;
  totalDiff: number;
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
  const earned = getTotalEarnedSinceProration(logs, profile, currentDate);
  const visitsRemaining = Math.max(0, proratedReq - earned);
  const weeksRemaining = getPaceWeeksRemaining(currentDate, profile, asOfDate);
  const visitsPerWeekNeeded =
    weeksRemaining > 0 ? visitsRemaining / weeksRemaining : 0;
  const effectiveReq =
    (settings.standardRequirement || 1014) - (profile.exemptHours || 0) * 48;
  const requiredPace = Math.max(0, effectiveReq) / 48;
  const diffPerWeek = visitsPerWeekNeeded - requiredPace;
  const isBehind = diffPerWeek > 0;
  const isAhead = diffPerWeek < 0;
  const totalDiff = diffPerWeek * weeksRemaining;
  return {
    visitsPerWeekNeeded,
    weeksRemaining,
    requiredPace,
    diffPerWeek,
    totalDiff,
    isBehind,
    isAhead,
  };
}
