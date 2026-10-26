// useClinicianData — shared hook that loads a clinician's scorecard data once
// (cached via the in-memory loaders) and computes the derived values every
// scorecard sub-page needs: profile, stats, carryover, report end date,
// matched logs/short-visits, the time-off context, and a preview evaluation.
import { useState, useEffect, useMemo } from "react";
import { useUser } from "@/lib/userContext";
import {
  ClinicianProfile,
  MonthlyVisitLog,
  getClinicianStats,
  getCurrentFiscalYearBounds,
  loadSettingsAsync,
  loadCliniciansAsync,
  loadLogsAsync,
  saveClinicianAsync,
  GlobalSettings,
  defaultSettings,
  ShortVisitMonthly,
  ShortVisitDetail,
  loadShortVisitsAsync,
  saveManualShortVisitDetail,
  deleteManualShortVisitDetail,
  TimeOffRequest,
  loadTimeOffRequestsAsync,
  saveTimeOffRequestAsync,
  loadImportsAsync,
} from "@/lib/calculations";
import { entryTimeOffHours } from "@/lib/timeOffTypes";
import { computeLatestReportEndDate } from "@/lib/reportEndDate";
import {
  computeYearEndCarryover,
  loadYearlySettingsAsync,
} from "@/lib/yearSettings";
import type { TimeOffDateEntry } from "@/lib/timeOffTypes";
import {
  evaluateTimeOffRequest,
  TimeOffContext,
} from "@/lib/timeOffCalculator";
import {
  loadPtoReliefAsync,
  getReliefHours,
  setPtoReliefAsync,
  PtoReliefMap,
} from "@/lib/ptoRelief";
import { getPtoWeeksRemaining } from "@/lib/ptoWeeks";
import { format } from "date-fns";
import { getEffectiveSettings } from "@/lib/yearSettings";

export interface ClinicianData {
  loading: boolean;
  settings: GlobalSettings;
  safeSettings: GlobalSettings;
  clinicians: ClinicianProfile[];
  setClinicians: React.Dispatch<React.SetStateAction<ClinicianProfile[]>>;
  profile: ClinicianProfile | null;
  stats: ReturnType<typeof getClinicianStats> | null;
  carryover: number;
  reportEndDate: Date | null;
  currentDate: Date;
  fyBounds: ReturnType<typeof getCurrentFiscalYearBounds>;
  clinicianLogs: MonthlyVisitLog[];
  clinicianShortVisits: ShortVisitMonthly[];
  isPartTime: boolean;
  isPreviewing: boolean;
  effectiveRole: string;
  timeOffContext: TimeOffContext | null;
  previewResult: ReturnType<typeof evaluateTimeOffRequest> | null;
  balancePercent: number;
  ptoReliefMap: import("@/lib/ptoRelief").PtoReliefMap;
  transitionCurve: number; // transition-year curve hrs applied to negative balances (clip at 0)
  showCurveCard: boolean; // admin toggle to show a Curve card on scorecards
  // helpers
  getShortVisitsForMonth: (
    month: number,
    year: number,
  ) => ShortVisitMonthly | null;
  reloadShortVisits: () => Promise<void>;
  saveTimeOffTaken: (entries: any[]) => Promise<void>;
  setPtoRelief: (hours: number, note: string) => Promise<void>;
  submitTimeOffRequest: (
    dates: { date: string; type: "full" | "half" }[],
    source: "PLAWA" | "Employer PTO" | "Unpaid",
    reason: string,
  ) => Promise<void>;
}

const normalizeName = (n: string) =>
  n
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export function useClinicianData(): ClinicianData {
  const { role, userEmail, loginAsClinicianId } = useUser();
  const currentDate = new Date();
  const fyBounds = getCurrentFiscalYearBounds(currentDate);

  const [settings, setSettings] = useState<GlobalSettings>(defaultSettings);
  const [clinicians, setClinicians] = useState<ClinicianProfile[]>([]);
  const [logs, setLogs] = useState<MonthlyVisitLog[]>([]);
  const [shortVisits, setShortVisits] = useState<ShortVisitMonthly[]>([]);
  const [reportEndDate, setReportEndDate] = useState<Date | null>(null);
  const [ptoReliefMap, setPtoReliefMap] = useState<PtoReliefMap>({});
  const [transitionCurve, setTransitionCurve] = useState<number>(0);
  const [showCurveCard, setShowCurveCard] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Data load timeout")), 15000),
      );
      const isFullPageLoad = false;
      try {
        const [s, c, sv, imp, relief, yearly] = await Promise.race([
          Promise.all([
            loadSettingsAsync(isFullPageLoad).catch(() => null as any),
            loadCliniciansAsync(isFullPageLoad).catch(() => [] as any[]),
            loadShortVisitsAsync(isFullPageLoad).catch(() => [] as any[]),
            loadImportsAsync(isFullPageLoad).catch(() => [] as any[]),
            loadPtoReliefAsync(isFullPageLoad).catch(() => ({}) as any),
            loadYearlySettingsAsync(isFullPageLoad).catch(() => ({}) as any),
          ]),
          timeoutPromise,
        ]);
        if (s) setSettings(s);
        setClinicians(c);
        setShortVisits(sv);
        setReportEndDate(computeLatestReportEndDate(imp));
        setPtoReliefMap(relief || {});
        // Resolve the transition-year curve for the current fiscal year.
        const eff = getEffectiveSettings(
          s || defaultSettings,
          currentDate.getFullYear(),
          yearly || {},
        );
        setTransitionCurve(eff.transitionCurveHours ?? 0);
        setShowCurveCard(eff.showCurveCard === true);
        const l = await Promise.race([
          loadLogsAsync(isFullPageLoad).catch(() => [] as any[]),
          timeoutPromise,
        ]);
        setLogs(l);
      } catch {
        // render with partial data
      }
      setLoading(false);
    }
    loadData();
  }, []);

  const isPreviewing = !!loginAsClinicianId && role === "Admin";
  const effectiveRole = isPreviewing ? "Clinician" : role;

  // Match profile by loginAsClinicianId (admin preview) or email.
  const profile = useMemo<ClinicianProfile | null>(() => {
    let p: ClinicianProfile | null = loginAsClinicianId
      ? clinicians.find((c) => c.id === loginAsClinicianId) || null
      : userEmail
        ? clinicians.find(
            (c) => c.email?.toLowerCase() === userEmail.toLowerCase(),
          ) || null
        : null;

    // Fallback: remapped local_ ID -> name match
    if (!p && loginAsClinicianId) {
      try {
        const savedCl = localStorage.getItem("cacts_clinicians");
        if (savedCl) {
          const localCl = JSON.parse(savedCl);
          const oldCl = localCl.find((c: any) => c.id === loginAsClinicianId);
          if (oldCl) {
            const normOldName = normalizeName(oldCl.name);
            p =
              clinicians.find((c) => normalizeName(c.name) === normOldName) ||
              null;
          }
        }
      } catch {
        // ignore
      }
    }
    return p;
  }, [clinicians, loginAsClinicianId, userEmail]);

  const clinicianLogs = useMemo(() => {
    if (!profile) return [];
    return logs.filter((l) => {
      if (l.clinicianId === profile.id) return true;
      if (
        l.clinicianName &&
        normalizeName(l.clinicianName) === normalizeName(profile.name)
      )
        return true;
      const logClinician = clinicians.find((c) => c.id === l.clinicianId);
      return (
        !!logClinician &&
        normalizeName(logClinician.name) === normalizeName(profile.name)
      );
    });
  }, [logs, profile, clinicians]);

  const clinicianShortVisits = useMemo(() => {
    if (!profile) return [];
    return shortVisits.filter(
      (sv) => normalizeName(sv.clinicianName) === normalizeName(profile.name),
    );
  }, [shortVisits, profile]);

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
      profile
        ? getClinicianStats(
            profile,
            clinicianLogs,
            currentDate,
            safeSettings,
            reportEndDate,
          )
        : null,
    [profile, clinicianLogs, currentDate, safeSettings, reportEndDate],
  );

  const isPartTime = profile?.employmentType === "Part-Time";

  const carryover = useMemo(() => {
    if (!profile || !stats || isPartTime) return 0;
    return computeYearEndCarryover(
      profile,
      clinicianLogs,
      safeSettings,
      currentDate.getFullYear(),
    ).carryover_hours;
  }, [profile, stats, isPartTime, clinicianLogs, safeSettings, currentDate]);

  const timeOffContext = useMemo<TimeOffContext | null>(() => {
    if (!profile || !stats) return null;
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
      pto_relief_hours: getReliefHours(ptoReliefMap, profile.id),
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
  }, [profile, stats, carryover, currentDate, ptoReliefMap, transitionCurve]);

  const previewResult = useMemo(
    () =>
      timeOffContext
        ? evaluateTimeOffRequest(timeOffContext, {
            requested_hours: 0,
            request_reason: null,
          })
        : null,
    [timeOffContext],
  );

  const balancePercent = previewResult
    ? Math.max(
        0,
        Math.min(100, ((previewResult.available_balance + 40) / 160) * 100),
      )
    : 0;

  const getShortVisitsForMonth = (month: number, year: number) =>
    clinicianShortVisits.find((sv) => sv.month === month && sv.year === year) ||
    null;

  const reloadShortVisits = async () => {
    const sv = await loadShortVisitsAsync(true);
    setShortVisits(sv);
  };

  const saveTimeOffTaken = async (entries: any[]) => {
    if (!profile) return;
    const updated = { ...profile, timeOffTaken: entries };
    await saveClinicianAsync(updated);
    setClinicians((prev) =>
      prev.map((c) => (c.id === profile.id ? updated : c)),
    );
  };

  const setPtoRelief = async (hours: number, note: string) => {
    if (!profile) return;
    const updated = await setPtoReliefAsync(
      profile.id,
      profile.name,
      hours,
      note,
      userEmail,
    );
    setPtoReliefMap(updated);
  };

  const submitTimeOffRequest = async (
    dates: { date: string; type: "full" | "half" }[],
    source: "PLAWA" | "Employer PTO" | "Unpaid",
    reason: string,
  ) => {
    if (!profile) return;
    const req: TimeOffRequest = {
      id: "local_" + Math.random().toString(36).substr(2, 9),
      clinicianId: profile.id,
      clinicianName: profile.name,
      dates,
      source,
      reason,
      status: "Pending",
      submittedDate: new Date().toISOString(),
    };
    await saveTimeOffRequestAsync(req);
  };

  return {
    loading,
    settings,
    safeSettings,
    clinicians,
    setClinicians,
    profile,
    stats,
    carryover,
    reportEndDate,
    currentDate,
    fyBounds,
    clinicianLogs,
    clinicianShortVisits,
    isPartTime,
    isPreviewing,
    effectiveRole,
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

// Re-export short-visit helpers for the monthly breakdown page.
export { saveManualShortVisitDetail, deleteManualShortVisitDetail };
