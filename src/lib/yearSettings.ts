// Per-fiscal-year settings model + live carryover calculation.
// Fully self-contained (separate persistence) so calculations.ts does not need
// to change. calculations.ts is imported here only for the shared types.
import type {
  GlobalSettings,
  ClinicianProfile,
  MonthlyVisitLog,
} from "./calculations";

// Per-fiscal-year override settings. Admins pre-configure the upcoming year's
// numbers here; they automatically take effect on January 1 of that year.
// Any field left unset falls back to the base GlobalSettings value.
export interface YearlySettings {
  standardRequirement?: number;
  partTimeRequirement?: number;
  officeWorkDays?: Record<string, boolean>;
  holidays?: { date: string; name: string }[];
  admins?: { name: string; email: string }[];
  adminEmails?: string[];
  timeOffEnabled?: boolean;
  ptoAccrualRate?: number; // clinical hrs worked per 1 PTO hr accrued (default 10)
  borrowingFloor?: number; // lowest allowed balance (default -40)
  borrowingCap?: number; // highest allowed balance (default 120)
  // Transition-year "curve": hours to relieve ALL clinicians' negative PTO
  // balances. When applied, a clinician's natural negative balance is reduced
  // by the curve amount but never pushed above 0 (clipped at 0). Only applied
  // to full-time clinicians. Admins can toggle a Curve card on scorecards.
  transitionCurveHours?: number;
  showCurveCard?: boolean;
}

export type YearlySettingsMap = Record<number, YearlySettings>;

// Default PTO rules used when a year has no override.
export const DEFAULT_PTO_ACCRUAL_RATE = 10;
export const DEFAULT_BORROWING_FLOOR = -40;
export const DEFAULT_BORROWING_CAP = 120;

const DEFAULT_OFFICE_DAYS: Record<string, boolean> = {
  monday: true,
  tuesday: true,
  wednesday: true,
  thursday: true,
  friday: true,
  saturday: false,
  sunday: false,
};

// Effective settings = base GlobalSettings + PTO rule numbers. Extending the
// interface (rather than editing calculations.ts) keeps this self-contained.
export interface EffectiveSettings extends GlobalSettings {
  ptoAccrualRate: number;
  borrowingFloor: number;
  borrowingCap: number;
  transitionCurveHours?: number; // transition-year curve hrs (default 0)
  showCurveCard?: boolean; // show a Curve card on scorecards (default false)
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

// Local copy of effective-requirement to avoid a value-import cycle back into
// calculations.ts (which only exports the type here).
function effectiveRequirement(
  profile: ClinicianProfile,
  settings: GlobalSettings,
): number {
  let base = settings.standardRequirement;
  if (profile.employmentType === "Part-Time")
    base = settings.partTimeRequirement;
  return Math.max(0, base - (profile.exemptHours || 0) * 48);
}

// Resolve the effective settings for a given fiscal (calendar) year.
// If the admin configured a yearly override for that year, it is merged on top
// of the base settings; otherwise the base settings are used (with PTO-rule
// defaults filled in). Every calculation should consult this so upcoming-year
// numbers automatically apply when January 1 arrives.
export function getEffectiveSettings(
  base: GlobalSettings,
  year: number,
  yearly?: YearlySettingsMap,
): EffectiveSettings {
  const merged: EffectiveSettings = {
    ...base,
    officeWorkDays: base.officeWorkDays || DEFAULT_OFFICE_DAYS,
    holidays: base.holidays || [],
    ptoAccrualRate: DEFAULT_PTO_ACCRUAL_RATE,
    borrowingFloor: DEFAULT_BORROWING_FLOOR,
    borrowingCap: DEFAULT_BORROWING_CAP,
    transitionCurveHours: 0,
    showCurveCard: false,
  };
  const y =
    (yearly || (base as any))?.[year] ?? (base as any).yearlySettings?.[year];
  if (!y) return merged;
  return {
    ...merged,
    standardRequirement: y.standardRequirement ?? merged.standardRequirement,
    partTimeRequirement: y.partTimeRequirement ?? merged.partTimeRequirement,
    officeWorkDays: y.officeWorkDays ?? merged.officeWorkDays,
    holidays: y.holidays ?? merged.holidays,
    admins: y.admins ?? merged.admins,
    adminEmails: y.adminEmails ?? merged.adminEmails,
    timeOffEnabled:
      y.timeOffEnabled === false ? false : merged.timeOffEnabled !== false,
    ptoAccrualRate: y.ptoAccrualRate ?? merged.ptoAccrualRate,
    borrowingFloor: y.borrowingFloor ?? merged.borrowingFloor,
    borrowingCap: y.borrowingCap ?? merged.borrowingCap,
    transitionCurveHours: y.transitionCurveHours ?? merged.transitionCurveHours,
    showCurveCard: y.showCurveCard ?? merged.showCurveCard,
  };
}

// Compute the PTO balance carried over from the previous fiscal year into the
// current one, using a LIVE calculation from prior-year data (no snapshot).
// prior-year final balance = prior-year accrued PTO − prior-year time off taken,
// clamped to that year's borrowing floor/cap. Part-timers get no carryover.
export function computeYearEndCarryover(
  profile: ClinicianProfile,
  logs: MonthlyVisitLog[],
  baseSettings: GlobalSettings,
  currentYear: number,
  yearly?: YearlySettingsMap,
): { carryover_hours: number; carryover_year: number } {
  const priorYear = currentYear - 1;
  if (profile.employmentType === "Part-Time") {
    return { carryover_hours: 0, carryover_year: priorYear };
  }
  // Carryover only applies once the calendar-year fiscal system has a
  // complete prior year. 2026 is the first calendar-year fiscal year, so its
  // ending balance first carries into 2027. There is no carryover from 2025
  // (which ran under the prior Dec 1–Nov 30 fiscal year).
  const FIRST_CARRYOVER_YEAR = 2027;
  if (currentYear < FIRST_CARRYOVER_YEAR) {
    return { carryover_hours: 0, carryover_year: priorYear };
  }
  const priorSettings = getEffectiveSettings(baseSettings, priorYear, yearly);
  const accrualRate = priorSettings.ptoAccrualRate || DEFAULT_PTO_ACCRUAL_RATE;
  const floor = priorSettings.borrowingFloor ?? DEFAULT_BORROWING_FLOOR;
  const cap = priorSettings.borrowingCap ?? DEFAULT_BORROWING_CAP;

  // Prior-year clinical hours (1 visit = 1 hour)
  let priorClinicalHours = 0;
  for (const log of logs) {
    if (log.year === priorYear) priorClinicalHours += log.show;
  }
  const priorAccrued = round1(priorClinicalHours / accrualRate);

  // Prior-year time-off taken hours (timezone-safe year extraction via string)
  const priorReq = effectiveRequirement(profile, priorSettings);
  const priorRequiredPace = round1(priorReq / 48);
  const daysPerWeek = (() => {
    const wd = profile.workingDays || {};
    const count = Object.values(wd).filter(Boolean).length;
    return count > 0 ? count : 5;
  })();
  const hoursPerDay = round1(priorRequiredPace / daysPerWeek);
  const priorTakenHours = round1(
    (profile.timeOffTaken || [])
      .filter((t) => parseInt((t.date || "").slice(0, 4), 10) === priorYear)
      .reduce(
        (sum, t) => sum + (t.type === "half" ? hoursPerDay / 2 : hoursPerDay),
        0,
      ),
  );

  let carryover = round1(priorAccrued - priorTakenHours);
  carryover = Math.max(floor, Math.min(cap, carryover));
  return { carryover_hours: carryover, carryover_year: priorYear };
}

// ── Persistence (separate from GlobalSettings) ──
// Stored in localStorage `cacts_yearly_settings` and synced best-effort to a
// SharePoint "YearlySettings" list so other admins see the same config. If the
// SP list is missing/sync fails, localStorage remains the source of truth.
const LS_KEY = "cacts_yearly_settings";

let _cache: YearlySettingsMap | null = null;
let _cacheTime = 0;

export async function loadYearlySettingsAsync(
  forceRefresh = false,
): Promise<YearlySettingsMap> {
  if (
    _cache &&
    (!forceRefresh || Date.now() - _cacheTime < 4000) &&
    Date.now() - _cacheTime < 300000
  ) {
    return _cache;
  }

  let spMap: YearlySettingsMap = {};
  try {
    const { fetchSharePointList, findDataColumn } =
      await import("./sharepoint");
    const items = await fetchSharePointList("YearlySettings");
    if (items && items.length > 0) {
      const dataCol = await findDataColumn("YearlySettings");
      const item = items[0];
      const jsonStr = dataCol ? item[dataCol] || item.Data : item.Data;
      if (jsonStr) {
        const parsed = JSON.parse(jsonStr);
        if (parsed && typeof parsed === "object") spMap = parsed;
      }
    }
  } catch (e) {
    // List may not exist yet — that's fine, fall back to localStorage.
    console.warn("[yearSettings] SP load failed, using localStorage", e);
  }

  let localMap: YearlySettingsMap = {};
  const saved = localStorage.getItem(LS_KEY);
  if (saved) {
    try {
      localMap = JSON.parse(saved);
    } catch {}
  }

  // Prefer SP; fill in local-only years
  const merged: YearlySettingsMap = { ...spMap };
  for (const [y, v] of Object.entries(localMap)) {
    if (!merged[Number(y)]) merged[Number(y)] = v;
  }
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(merged));
  } catch {}
  _cache = merged;
  _cacheTime = Date.now();
  return merged;
}

export async function saveYearlySettingsAsync(
  map: YearlySettingsMap,
): Promise<void> {
  _cache = map;
  _cacheTime = Date.now();
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(map));
  } catch {}
  try {
    const {
      fetchSharePointList,
      updateSharePointItem,
      createSharePointItem,
      ensureDataColumn,
      buildDataFields,
    } = await import("./sharepoint");
    await ensureDataColumn("YearlySettings");
    const items = await fetchSharePointList("YearlySettings");
    const dataStr = JSON.stringify(map);
    const fields = await buildDataFields(
      "YearlySettings",
      "YearlySettings",
      dataStr,
    );
    if (!fields) return; // no column available — skip SP, localStorage is the fallback
    if (items.length > 0) {
      await updateSharePointItem("YearlySettings", items[0].id, fields);
    } else {
      await createSharePointItem("YearlySettings", fields);
    }
  } catch (e: any) {
    console.error("[yearSettings] SP save failed:", e?.message || e);
  }
}

export function invalidateYearlySettingsCache() {
  _cache = null;
}
