// useMockClinicianData — same shape as useClinicianData but returns the mock
// clinician (Jordan Rivera) with sample logs, short visits, and time-off
// entries. Used by the demo sub-pages so the sidebar links on the Demo
// Scorecard show populated content without touching SharePoint.
import { useMemo, useEffect, useState } from "react";
import {
  ClinicianProfile,
  MonthlyVisitLog,
  getClinicianStats,
  getCurrentFiscalYearBounds,
  GlobalSettings,
  defaultSettings,
  ShortVisitMonthly,
} from "@/lib/calculations";
import { entryTimeOffHours } from "@/lib/timeOffTypes";
import { MOCK_PROFILE, MOCK_LOGS, MOCK_SHORT_VISITS } from "@/lib/mockData";
import type { TimeOffDateEntry } from "@/lib/timeOffTypes";
import { computeYearEndCarryover } from "@/lib/yearSettings";
import {
  loadYearlySettingsAsync,
  getEffectiveSettings,
} from "@/lib/yearSettings";
import {
  evaluateTimeOffRequest,
  TimeOffContext,
} from "@/lib/timeOffCalculator";
import { getPtoWeeksRemaining } from "@/lib/ptoWeeks";
import { format } from "date-fns";
import type { ClinicianData } from "@/hooks/useClinicianData";

export function useMockClinicianData(): ClinicianData {
  const currentDate = new Date();
  const fyBounds = getCurrentFiscalYearBounds(currentDate);
  const settings: GlobalSettings = { ...defaultSettings };

  // Load the yearly settings so the demo reflects the admin-configured
  // transition-year curve (and show-card toggle) for the current year.
  const [transitionCurve, setTransitionCurve] = useState<number>(0);
  const [showCurveCard, setShowCurveCard] = useState<boolean>(false);
  useEffect(() => {
    loadYearlySettingsAsync()
      .then((yearly) => {
        const eff = getEffectiveSettings(
          settings,
          currentDate.getFullYear(),
          yearly || {},
        );
        setTransitionCurve(eff.transitionCurveHours ?? 0);
        setShowCurveCard(eff.showCurveCard === true);
      })
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const profile: ClinicianProfile = MOCK_PROFILE;
  const logs: MonthlyVisitLog[] = MOCK_LOGS;
  const shortVisits: ShortVisitMonthly[] = MOCK_SHORT_VISITS;
  const reportEndDate: Date | null = null;

  const safeSettings = useMemo(
    () => ({
      ...settings,
      officeWorkDays: settings.officeWorkDays || defaultSettings.officeWorkDays,
      holidays: settings.holidays || [],
    }),
    [settings],
  );

  const stats = useMemo(
    () =>
      getClinicianStats(
        profile,
        logs,
        currentDate,
        safeSettings,
        reportEndDate,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const isPartTime = profile.employmentType === "Part-Time";

  const carryover = useMemo(() => {
    if (isPartTime) return 0;
    return computeYearEndCarryover(
      profile,
      logs,
      safeSettings,
      currentDate.getFullYear(),
    ).carryover_hours;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const timeOffContext = useMemo<TimeOffContext>(() => {
    return {
      clinician_name: profile.name,
      hire_date:
        profile.hireDate && !isNaN(profile.hireDate.getTime())
          ? format(profile.hireDate, "yyyy-MM-dd")
          : format(new Date("2000-01-01"), "yyyy-MM-dd"),
      today_date: format(currentDate, "yyyy-MM-dd"),
      visits_completed: stats.totalEarned,
      hours_worked_ytd: stats.totalEarnedFullFY ?? stats.totalEarned,
      plawa_hours_used: ((profile.timeOffTaken || []) as TimeOffDateEntry[])
        .filter((t) => t.source === "PLAWA")
        .reduce(
          (sum, t) =>
            sum + (t.slots != null ? t.slots : t.type === "half" ? 4 : 8),
          0,
        ),
      employer_pto_days_used: (
        (profile.timeOffTaken || []) as TimeOffDateEntry[]
      )
        .filter((t) => t.source === "Employer PTO")
        .reduce(
          (sum, t) =>
            sum + (t.slots != null ? t.slots / 8 : t.type === "half" ? 0.5 : 1),
          0,
        ),
      weeks_remaining: getPtoWeeksRemaining(
        currentDate,
        profile,
        reportEndDate,
      ),
      weeks_off_already_planned: 0,
      annual_visit_target: stats.effectiveReq,
      pace_needed: stats.visitsPerWeekNeeded ?? 0,
      carryover_hours: carryover,
      pto_relief_hours: 8,
      transition_curve_hours: transitionCurve,
      days_per_week_worked: (() => {
        const wd = profile.workingDays || {};
        const count = Object.values(wd).filter(Boolean).length;
        return count > 0 ? count : 5;
      })(),
      time_off_hours_taken: (() => {
        const requiredPace = (stats.effectiveReq || 1014) / 48;
        const daysPerWeek = (() => {
          const wd = profile.workingDays || {};
          const count = Object.values(wd).filter(Boolean).length;
          return count > 0 ? count : 5;
        })();
        const hoursPerDay = requiredPace / daysPerWeek;
        const taken = profile.timeOffTaken || [];
        return (
          Math.round(
            taken.reduce(
              (sum, t) => sum + entryTimeOffHours(t, hoursPerDay),
              0,
            ) * 10,
          ) / 10
        );
      })(),
    };
  }, [transitionCurve]);

  const previewResult = useMemo(
    () =>
      evaluateTimeOffRequest(timeOffContext, {
        requested_hours: 0,
        request_reason: null,
      }),
    [timeOffContext],
  );

  const balancePercent = previewResult
    ? Math.max(
        0,
        Math.min(100, ((previewResult.available_balance + 40) / 160) * 100),
      )
    : 0;

  const getShortVisitsForMonth = (month: number, year: number) =>
    shortVisits.find((sv) => sv.month === month && sv.year === year) || null;

  const reloadShortVisits = async () => {};
  const saveTimeOffTaken = async () => {};
  const setPtoRelief = async () => {};
  const submitTimeOffRequest = async () => {};

  // Mock relief entry so the demo PTO page shows the admin-relief card.
  const ptoReliefMap: import("@/lib/ptoRelief").PtoReliefMap = {
    [profile.id]: {
      clinicianId: profile.id,
      clinicianName: profile.name,
      hours: 8,
      note: "Admin granted relief for extended illness",
      grantedBy: "admin@cactscounseling.com",
      grantedDate: new Date().toISOString(),
    },
  };

  return {
    loading: false,
    settings,
    safeSettings,
    clinicians: [profile],
    setClinicians: () => {},
    profile,
    stats,
    carryover,
    reportEndDate,
    currentDate,
    fyBounds,
    clinicianLogs: logs,
    clinicianShortVisits: shortVisits,
    isPartTime,
    isPreviewing: false,
    effectiveRole: "Clinician",
    timeOffContext,
    previewResult,
    balancePercent,
    ptoReliefMap,
    transitionCurve,
    showCurveCard,
    getShortVisitsForMonth,
    reloadShortVisits,
    saveTimeOffTaken,
    setPtoRelief,
    submitTimeOffRequest,
  };
}

export {
  saveManualShortVisitDetail,
  deleteManualShortVisitDetail,
} from "@/hooks/useClinicianData";
