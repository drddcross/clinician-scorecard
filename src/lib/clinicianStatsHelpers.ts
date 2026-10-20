// Helpers extracted from AdminDashboard so the roster's status badge uses the
// SAME pace projection as the scorecard / Deficit & Surplus page (full-FY
// earned ÷ Nov 30 weeks), not the legacy getClinicianStats status which can
// disagree with the surplus/deficit columns.
import type {
  ClinicianProfile,
  GlobalSettings,
  MonthlyVisitLog,
} from "./calculations";
import { getClinicianStats } from "./calculations";
import { getProjectedStatus } from "./paceProjection";

export interface ClinicianWithStats {
  profile: ClinicianProfile;
  stats: ReturnType<typeof getClinicianStats>;
  // Status derived from the pace projection so badges match the card math.
  projectedStatus: string;
}

export function normalizeName(n: string): string {
  return n
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

// Match a clinician's logs by ID with name-based fallbacks for ID mismatches
// (e.g. local_ → SharePoint ID remapping).
export function matchClinicianLogs(
  clinician: ClinicianProfile,
  logs: MonthlyVisitLog[],
  allClinicians: ClinicianProfile[],
): MonthlyVisitLog[] {
  return logs.filter((l) => {
    if (l.clinicianId === clinician.id) return true;
    if (
      l.clinicianName &&
      normalizeName(l.clinicianName) === normalizeName(clinician.name)
    )
      return true;
    const logClinician = allClinicians.find((cc) => cc.id === l.clinicianId);
    return (
      logClinician &&
      normalizeName(logClinician.name) === normalizeName(clinician.name)
    );
  });
}

// Build per-clinician stats with a projected status aligned to the pace
// projection (full-FY earned, Nov 30 weeks). `asOfDate` is the latest report
// end date (or null).
export function buildCliniciansWithStats(
  clinicians: ClinicianProfile[],
  logs: MonthlyVisitLog[],
  currentDate: Date,
  settings: GlobalSettings,
  asOfDate: Date | null,
): ClinicianWithStats[] {
  return clinicians.map((c) => {
    const clinicianLogs = matchClinicianLogs(c, logs, clinicians);
    const stats = getClinicianStats(
      c,
      clinicianLogs,
      currentDate,
      settings,
      asOfDate,
    );
    const projectedStatus = getProjectedStatus(
      c,
      clinicianLogs,
      currentDate,
      settings,
      asOfDate,
      stats.status,
    );
    return { profile: c, stats, projectedStatus };
  });
}
