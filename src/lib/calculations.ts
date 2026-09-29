// Cache-bust: v24 — grace window to avoid lag on in-app dashboard navigation
import {
  differenceInDays,
  differenceInCalendarWeeks,
  addDays,
  addMonths,
  isBefore,
  isAfter,
  startOfDay,
  format,
} from "date-fns";
import { parseLocalDate } from "./utils";

export interface ShortVisitDetail {
  id: string;
  clinicianName: string;
  clientIdentifier: string; // client initials
  date: string; // YYYY-MM-DD
  duration: "30 minutes" | "45 minutes";
  month: number; // 0-11 (derived from date for aggregation)
  year: number;
  source: "weekly-wrapup" | "manual";
  note?: string;
}

export interface ManualShortVisit {
  id: string;
  clinicianName: string;
  month: number; // 0-11
  year: number;
  count: number;
  note?: string;
}

// A short visit counts as a fraction of a full 60-minute visit:
// 30 min = 0.5 visit, 45 min = 0.75 visit
export function shortVisitEquivalent(duration: string): number {
  if (duration.includes("45")) return 0.75;
  return 0.5; // default to 30 min
}

export interface GlobalSettings {
  standardRequirement: number;
  partTimeRequirement: number;
  officeWorkDays: Record<string, boolean>;
  holidays: { date: string; name: string }[];
  adminEmails: string[];
  admins: { name: string; email: string }[];
  timeOffEnabled: boolean;
  manualShortVisits: ManualShortVisit[];
  manualShortVisitDetails: ShortVisitDetail[];
}

export const defaultSettings: GlobalSettings = {
  standardRequirement: 1014,
  partTimeRequirement: 507,
  timeOffEnabled: true,
  officeWorkDays: {
    monday: true,
    tuesday: true,
    wednesday: true,
    thursday: true,
    friday: true,
    saturday: false,
    sunday: false,
  },
  holidays: [
    { date: "2025-12-25", name: "Christmas" },
    { date: "2026-01-01", name: "New Year's Day" },
  ],
  adminEmails: [],
  admins: [],
  manualShortVisits: [],
  manualShortVisitDetails: [],
};

// Module-level cache to prevent redundant SharePoint fetches on every page navigation
let _settingsCache: GlobalSettings | null = null;
let _settingsCacheTime = 0;

export async function loadSettingsAsync(
  forceRefresh = false,
): Promise<GlobalSettings> {
  // Return cached data if available and not forced to refresh (cache valid for 5 minutes)
  if (
    _settingsCache &&
    (!forceRefresh || Date.now() - _settingsCacheTime < 4000) &&
    Date.now() - _settingsCacheTime < 300000
  ) {
    return _settingsCache;
  }

  try {
    const { fetchSharePointList, extractDataField } =
      await import("./sharepoint");
    const items = await fetchSharePointList("GlobalSettings");
    if (items.length > 0) {
      const jsonStr = await extractDataField("GlobalSettings", items[0]);
      if (jsonStr) {
        const parsed = JSON.parse(jsonStr);
        let settings = { ...defaultSettings, ...parsed };
        // Ensure timeOffEnabled is always a proper boolean (older saved settings may not have it)
        settings.timeOffEnabled =
          settings.timeOffEnabled === false ? false : true;
        if (!settings.admins) {
          settings.admins = (settings.adminEmails || []).map(
            (email: string) => ({ name: email.split("@")[0], email }),
          );
        }
        localStorage.setItem("cacts_settings", JSON.stringify(settings));
        _settingsCache = settings;
        _settingsCacheTime = Date.now();
        return settings;
      }
    }
  } catch (e) {
    console.error("Failed to load settings from SharePoint", e);
  }

  // Fallback to local storage ONLY if SharePoint didn't have data
  const saved = localStorage.getItem("cacts_settings");
  let settings = defaultSettings;
  if (saved) {
    try {
      settings = { ...defaultSettings, ...JSON.parse(saved) };
      settings.timeOffEnabled =
        settings.timeOffEnabled === false ? false : true;
    } catch (e) {}
  }
  if (!settings.admins) {
    settings.admins = (settings.adminEmails || []).map((email: string) => ({
      name: email.split("@")[0],
      email,
    }));
  }
  _settingsCache = settings;
  _settingsCacheTime = Date.now();
  return settings;
}

export async function saveSettingsAsync(settings: GlobalSettings) {
  localStorage.setItem("cacts_settings", JSON.stringify(settings));
  _settingsCache = settings;
  _settingsCacheTime = Date.now();
  try {
    const {
      fetchSharePointList,
      updateSharePointItem,
      createSharePointItem,
      ensureDataColumn,
      buildDataFields,
    } = await import("./sharepoint");
    await ensureDataColumn("GlobalSettings");
    const items = await fetchSharePointList("GlobalSettings");
    const dataStr = JSON.stringify(settings);
    const fields = await buildDataFields("GlobalSettings", "Settings", dataStr);
    if (!fields) return; // No column available, skip SP save
    if (items.length > 0) {
      await updateSharePointItem("GlobalSettings", items[0].id, fields);
    } else {
      await createSharePointItem("GlobalSettings", fields);
    }
  } catch (e: any) {
    console.error("Failed to save settings to SharePoint:", e?.message || e);
  }
}

let _cliniciansCache: ClinicianProfile[] | null = null;
let _cliniciansCacheTime = 0;
let _migrationStarted = false;
let _migrationLastRun = 0;

// One-time migration: push local-only logs, imports, and settings to SharePoint
// so other users can see them. Runs in the background, never blocks the UI.
// Only runs once per session AND only if there's local data to check.
async function migrateLocalDataToSharePoint() {
  if (_migrationStarted) return;
  // Only run if there's local data that might need migrating
  const hasLocalData =
    localStorage.getItem("cacts_logs") ||
    localStorage.getItem("cacts_imports") ||
    localStorage.getItem("cacts_settings");
  if (!hasLocalData) {
    _migrationStarted = true;
    return;
  }
  // Only run once per 10 minutes
  if (Date.now() - _migrationLastRun < 600000) return;
  _migrationStarted = true;
  _migrationLastRun = Date.now();

  try {
    // 1. Migrate settings
    const savedSettings = localStorage.getItem("cacts_settings");
    if (savedSettings) {
      const settings = JSON.parse(savedSettings);
      // Check if SP already has settings
      const { fetchSharePointList, findDataColumn } =
        await import("./sharepoint");
      const items = await fetchSharePointList("GlobalSettings");
      const dataCol = await findDataColumn("GlobalSettings");
      let hasSettings = false;
      if (dataCol && items.length > 0 && items[0][dataCol]) {
        hasSettings = true;
      }
      if (!hasSettings) {
        console.log(
          "[migrateLocalDataToSharePoint] Pushing settings to SharePoint",
        );
        await saveSettingsAsync(settings);
      }
    }

    // 2. Migrate logs
    const savedLogs = localStorage.getItem("cacts_logs");
    if (savedLogs) {
      const localLogs: MonthlyVisitLog[] = JSON.parse(savedLogs);
      if (localLogs.length > 0) {
        const { fetchSharePointList, findDataColumn } =
          await import("./sharepoint");
        const spItems = await fetchSharePointList("MonthlyLogs");
        const dataCol = await findDataColumn("MonthlyLogs");
        // Build set of SP log keys to know which local logs are missing
        const spKeys = new Set<string>();
        if (dataCol) {
          for (const item of spItems) {
            if (item[dataCol]) {
              try {
                const parsed = JSON.parse(item[dataCol]);
                spKeys.add(
                  `${parsed.clinicianId}||${parsed.month}||${parsed.year}`,
                );
              } catch {}
            }
          }
        }
        let pushed = 0;
        for (const log of localLogs) {
          const key = `${log.clinicianId}||${log.month}||${log.year}`;
          if (!spKeys.has(key)) {
            console.log(
              `[migrateLocalDataToSharePoint] Pushing log for ${log.clinicianName} (${log.month}/${log.year}) to SharePoint`,
            );
            const newId = await saveLogAsync(log);
            if (newId && newId !== log.id) {
              log.id = newId;
              pushed++;
            }
          }
        }
        // Update localStorage with new SP IDs, but DON'T wipe any data
        if (pushed > 0) {
          localStorage.setItem("cacts_logs", JSON.stringify(localLogs));
          _logsCache = null;
        }
      }
    }

    // 3. Migrate imports
    const savedImports = localStorage.getItem("cacts_imports");
    if (savedImports) {
      const localImports: ImportedDocument[] = JSON.parse(savedImports);
      if (localImports.length > 0) {
        const { fetchSharePointList, findDataColumn } =
          await import("./sharepoint");
        const spItems = await fetchSharePointList("ImportedReports");
        const dataCol = await findDataColumn("ImportedReports");
        const spFilenames = new Set<string>();
        if (dataCol) {
          for (const item of spItems) {
            if (item[dataCol]) {
              try {
                const parsed = JSON.parse(item[dataCol]);
                spFilenames.add(
                  `${parsed.filename}||${parsed.month}||${parsed.year}`,
                );
              } catch {}
            }
          }
        }
        for (const doc of localImports) {
          const key = `${doc.filename}||${doc.month}||${doc.year}`;
          if (!spFilenames.has(key)) {
            console.log(
              `[migrateLocalDataToSharePoint] Pushing import "${doc.filename}" to SharePoint`,
            );
            const newId = await saveImportAsync(doc);
            if (newId && newId !== doc.id) {
              doc.id = newId;
            }
          }
        }
        // Update localStorage with new SP IDs, but DON'T wipe any data
        localStorage.setItem("cacts_imports", JSON.stringify(localImports));
        _importsCache = null;
      }
    }

    console.log("[migrateLocalDataToSharePoint] Migration complete");
  } catch (e) {
    console.error("[migrateLocalDataToSharePoint] Migration failed:", e);
  }
}

export async function loadCliniciansAsync(
  forceRefresh = false,
): Promise<ClinicianProfile[]> {
  // Return cached data if available and not forced to refresh (cache valid for 5 minutes)
  if (
    _cliniciansCache &&
    (!forceRefresh || Date.now() - _cliniciansCacheTime < 4000) &&
    Date.now() - _cliniciansCacheTime < 300000
  ) {
    return _cliniciansCache;
  }

  let spClinicians: ClinicianProfile[] = [];
  let spFetchSucceeded = false;
  // Load settings (from cache — no extra SP call) so we can use the office schedule as the default working days
  const _loadedSettings = await loadSettingsAsync(false).catch(
    () => defaultSettings,
  );
  const _officeDefault =
    _loadedSettings.officeWorkDays || defaultSettings.officeWorkDays;
  try {
    const { fetchSharePointList, findDataColumn } =
      await import("./sharepoint");
    const items = await fetchSharePointList("Clinicians");
    if (items && Array.isArray(items)) {
      spFetchSucceeded = true;
      console.log(
        "[loadCliniciansAsync] SP clinicians loaded:",
        items.length,
        "items",
      );
      const dataCol = await findDataColumn("Clinicians");
      spClinicians = items
        .map((c: any) => {
          // Parse from detected JSON column
          let parsed: any = {};
          const jsonStr = dataCol
            ? c[dataCol] || c.Data || c.SettingsData || c.ClinicianData
            : c.Data || c.SettingsData || c.ClinicianData;
          if (jsonStr) {
            try {
              parsed = JSON.parse(jsonStr);
            } catch (e) {}
          }
          const name = (parsed.name || c.Title || c.Name || "").trim();
          const defaultWD = { ..._officeDefault };
          let workingDays = { ...defaultWD };
          let workingDaysFromSP = false;
          if (parsed.workingDays) {
            try {
              const wd =
                typeof parsed.workingDays === "string"
                  ? JSON.parse(parsed.workingDays)
                  : parsed.workingDays;
              if (wd && typeof wd === "object" && Object.keys(wd).length > 0) {
                const coerced = { ...defaultWD };
                const days = [
                  "monday",
                  "tuesday",
                  "wednesday",
                  "thursday",
                  "friday",
                  "saturday",
                  "sunday",
                ] as const;
                for (const day of days) {
                  const val = wd[day];
                  if (val !== undefined && val !== null) {
                    if (typeof val === "string") {
                      coerced[day] =
                        val.toLowerCase() === "true" || val === "1";
                    } else {
                      coerced[day] = Boolean(val);
                    }
                  }
                }
                workingDays = coerced;
                workingDaysFromSP = true;
              }
            } catch (e) {}
          }
          // Parse daySchedule (slots per day + bi-weekly pattern + hourly availability)
          let daySchedule: Record<string, DaySchedule> | undefined;
          if (parsed.daySchedule && typeof parsed.daySchedule === "object") {
            const ds: Record<string, DaySchedule> = {};
            for (const day of [
              "monday",
              "tuesday",
              "wednesday",
              "thursday",
              "friday",
              "saturday",
              "sunday",
            ]) {
              const entry = parsed.daySchedule[day];
              if (entry && typeof entry === "object") {
                ds[day] = {
                  slots: Number(entry.slots) || 8,
                  biweekly: Boolean(entry.biweekly),
                  availability: Array.isArray(entry.availability)
                    ? entry.availability
                    : undefined,
                };
              }
            }
            if (Object.keys(ds).length > 0) daySchedule = ds;
          }

          return {
            id: c.id,
            name,
            email: parsed.email || "",
            hireDate: parseLocalDate(parsed.hireDate),
            employmentType: parsed.employmentType || "Full-Time",
            workingDays,
            daySchedule,
            _workingDaysFromSP: workingDaysFromSP,
            exemptHours: Number(parsed.exemptHours) || 0,
            adjustmentNote: parsed.adjustmentNote || null,
            isActive: parsed.isActive !== false,
            isAdmin: parsed.isAdmin === true,
            autoAdded: parsed.autoAdded === true,
            timeOffTaken: Array.isArray(parsed.timeOffTaken)
              ? parsed.timeOffTaken
              : [],
            lastLogin: parsed.lastLogin || undefined,
          };
        })
        .filter((c) => {
          const lowerName = c.name.toLowerCase();
          return (
            c.name.length > 0 &&
            !lowerName.includes("full-time") &&
            !lowerName.includes("part-time") &&
            lowerName !== "clinician" &&
            lowerName !== "provider"
          );
        });
    }
  } catch (e) {
    console.error("Failed to load clinicians from SharePoint", e);
  }

  let localClinicians: ClinicianProfile[] = [];
  const saved = localStorage.getItem("cacts_clinicians");
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      localClinicians = parsed
        .map((c: any) => ({
          ...c,
          name: (c.name || "").trim(),
          hireDate: parseLocalDate(c.hireDate),
        }))
        .filter((c: any) => c.name.length > 0);
    } catch (e) {
      console.error("Failed to parse cacts_clinicians from localStorage", e);
    }
  }

  // CRITICAL: If SharePoint fetch succeeded but returned empty, AND we have local data,
  // do NOT overwrite local with empty. The SP list may be newly created or still syncing.
  // Only use SP data if it has items, or if there's no local data to fall back on.
  let merged: ClinicianProfile[];

  // Track ID remappings: when a clinician transitions from local_ ID to SP ID,
  // we need to update all logs that reference the old local_ ID.
  const idRemap: Record<string, string> = {};

  if (spClinicians.length > 0) {
    // SP has data — it's the shared source of truth.
    // Use SP as the base, but enrich with local-only data (profiles that haven't been saved to SP yet).
    const normalizeName = (n: string) =>
      n.toLowerCase().replace(/[^a-z0-9]/g, "");
    merged = spClinicians.map((sp) => {
      const localMatch = localClinicians.find(
        (lc) => normalizeName(lc.name) === normalizeName(sp.name),
      );
      if (localMatch) {
        // Track ID remapping
        if (localMatch.id !== sp.id) {
          idRemap[localMatch.id] = sp.id;
        }
        // Use SP as the base (shared truth), but if local has MORE complete data
        // (e.g., local has a real hireDate and SP has 2000-01-01 default), prefer local.
        let result = { ...sp, _workingDaysFromSP: undefined };
        // If SP has default hireDate (2000-01-01) but local has a real one, use local
        if (
          sp.hireDate.getFullYear() === 2000 &&
          localMatch.hireDate.getFullYear() !== 2000
        ) {
          result.hireDate = localMatch.hireDate;
        }
        // If SP has no email but local does, use local
        if (!sp.email && localMatch.email) {
          result.email = localMatch.email;
        }
        // If SP has no exemptHours but local does, use local
        if (!sp.exemptHours && localMatch.exemptHours) {
          result.exemptHours = localMatch.exemptHours;
        }
        // If SP has default workingDays (all true = 5 days) but local has specific ones, use local
        const spCount = [
          "monday",
          "tuesday",
          "wednesday",
          "thursday",
          "friday",
          "saturday",
          "sunday",
        ].filter((d) => sp.workingDays[d] === true).length;
        const localCount = [
          "monday",
          "tuesday",
          "wednesday",
          "thursday",
          "friday",
          "saturday",
          "sunday",
        ].filter((d) => localMatch.workingDays[d] === true).length;
        if (spCount === 5 && localCount !== 5 && localCount > 0) {
          result.workingDays = localMatch.workingDays;
        }
        return result;
      }
      // No local match — use SP data as-is
      return { ...sp, _workingDaysFromSP: undefined };
    });
    // Add local-only clinicians that aren't in SP yet
    for (const lc of localClinicians) {
      const normLc = normalizeName(lc.name);
      if (!merged.find((c) => normalizeName(c.name) === normLc)) {
        merged.push({ ...lc });
        saveClinicianAsync(lc).catch((e) =>
          console.error("Auto-migrate failed", e),
        );
      }
    }
  } else if (localClinicians.length > 0) {
    merged = localClinicians;
  } else {
    // Both empty — try to rebuild from imported documents
    merged = await rebuildCliniciansFromImports();
  }

  // If any clinician IDs changed (local_ → SP), remap all logs to use the new IDs
  if (Object.keys(idRemap).length > 0) {
    try {
      const savedLogs = localStorage.getItem("cacts_logs");
      if (savedLogs) {
        const allLogs: MonthlyVisitLog[] = JSON.parse(savedLogs);
        let logsChanged = false;
        for (const log of allLogs) {
          if (idRemap[log.clinicianId]) {
            log.clinicianId = idRemap[log.clinicianId];
            logsChanged = true;
          }
        }
        if (logsChanged) {
          localStorage.setItem("cacts_logs", JSON.stringify(allLogs));
          _logsCache = null; // Force reload of logs cache
          // NOTE: SP sync of remapped logs is handled by saveAndSyncDoc.
          // Do not call saveLogAsync here to avoid race conditions.
        }
      }
      // Also remap import document data
      const savedImports = localStorage.getItem("cacts_imports");
      if (savedImports) {
        const allImports: ImportedDocument[] = JSON.parse(savedImports);
        let importsChanged = false;
        for (const doc of allImports) {
          for (const row of doc.data) {
            if (row.clinicianId && idRemap[row.clinicianId]) {
              row.clinicianId = idRemap[row.clinicianId];
              importsChanged = true;
            }
          }
        }
        if (importsChanged) {
          localStorage.setItem("cacts_imports", JSON.stringify(allImports));
          _importsCache = null;
        }
      }
    } catch (e) {
      console.error("Failed to remap log IDs after clinician ID change", e);
    }
  }

  // CRITICAL: Use read-modify-write to avoid race condition.
  // SAFETY: Never overwrite localStorage with empty data if we already have data.
  // If SP returned empty and we have local data, keep local data.
  if (merged.length === 0 && localClinicians.length > 0) {
    merged = localClinicians;
  }
  try {
    const currentRaw = localStorage.getItem("cacts_clinicians");
    if (!currentRaw || JSON.stringify(merged) !== currentRaw) {
      localStorage.setItem("cacts_clinicians", JSON.stringify(merged));
    }
  } catch (e) {
    localStorage.setItem("cacts_clinicians", JSON.stringify(merged));
  }
  _cliniciansCache = merged;
  _cliniciansCacheTime = Date.now();

  // Auto-migrate local-only logs and imports to SharePoint in the background.
  // Only runs once per session and only if there's local data that hasn't been migrated yet.
  // The migration function checks SharePoint for existing data before pushing, so it's safe.
  if (!_migrationStarted) {
    migrateLocalDataToSharePoint();
  }

  return merged;
}

// Rebuild clinician roster from imported attendance report documents
export async function rebuildCliniciansFromImports(): Promise<
  ClinicianProfile[]
> {
  try {
    const imports = await loadImportsAsync(true);
    const settings = await loadSettingsAsync().catch(() => defaultSettings);
    // Use the office schedule as the default working days for auto-created clinicians
    const officeDays =
      settings.officeWorkDays || defaultSettings.officeWorkDays;
    const seen = new Set<string>();
    const clinicians: ClinicianProfile[] = [];
    const normalizeName = (n: string) =>
      n.toLowerCase().replace(/[^a-z0-9]/g, "");

    for (const doc of imports) {
      for (const row of doc.data) {
        const name = (row.clinicianName || "").trim();
        if (!name) continue;
        const norm = normalizeName(name);
        if (seen.has(norm)) continue;
        seen.add(norm);

        const clinician: ClinicianProfile = {
          id:
            row.clinicianId ||
            "local_" + Math.random().toString(36).substr(2, 9),
          name,
          employmentType: "Full-Time",
          workingDays: { ...officeDays },
          exemptHours: 0,
          adjustmentNote: null,
          hireDate: new Date("2000-01-01"),
          isActive: true,
          isAdmin: false,
          autoAdded: true,
        };
        clinicians.push(clinician);
      }
    }

    if (clinicians.length > 0) {
      localStorage.setItem("cacts_clinicians", JSON.stringify(clinicians));
      // Migrate to SharePoint in background
      clinicians.forEach((c) =>
        saveClinicianAsync(c).catch((e) =>
          console.error("Rebuild migrate failed", e),
        ),
      );
    }

    return clinicians;
  } catch (e) {
    console.error("Failed to rebuild clinicians from imports", e);
    return [];
  }
}

export async function saveClinicianAsync(clinician: ClinicianProfile) {
  // Invalidate cache so next load picks up the change
  _cliniciansCache = null;
  try {
    const {
      updateSharePointItem,
      createSharePointItem,
      ensureDataColumn,
      buildDataFields,
    } = await import("./sharepoint");
    await ensureDataColumn("Clinicians");
    // Store everything in the detected JSON column
    const data = JSON.stringify({
      name: clinician.name,
      email: clinician.email || "",
      hireDate: clinician.hireDate.toISOString(),
      employmentType: clinician.employmentType,
      workingDays: clinician.workingDays,
      daySchedule: clinician.daySchedule || null,
      exemptHours: clinician.exemptHours,
      adjustmentNote: clinician.adjustmentNote || null,
      isActive: clinician.isActive,
      isAdmin: clinician.isAdmin,
      autoAdded: clinician.autoAdded || false,
      timeOffTaken: clinician.timeOffTaken || [],
      lastLogin: clinician.lastLogin || null,
    });
    const fields = await buildDataFields("Clinicians", clinician.name, data);
    if (!fields) return clinician.id; // No column available, skip SP save

    if (clinician.id && clinician.id.startsWith("local_")) {
      const res = await createSharePointItem("Clinicians", fields);
      return res?.id || clinician.id;
    } else if (clinician.id && clinician.id.length > 0) {
      await updateSharePointItem("Clinicians", clinician.id, fields);
      return clinician.id;
    } else {
      const res = await createSharePointItem("Clinicians", fields);
      return res?.id;
    }
  } catch (e: any) {
    console.error("Failed to save clinician to SharePoint:", e?.message || e);
    return clinician.id;
  }
}

// updateLastLogin moved to ./lastLogin.ts (re-exported for backward compat)
export { updateLastLogin } from "./lastLogin";

export async function deleteClinicianAsync(id: string) {
  _cliniciansCache = null;
  try {
    const { deleteSharePointItem } = await import("./sharepoint");
    if (id && !id.startsWith("local_")) {
      await deleteSharePointItem("Clinicians", id);
    }
  } catch (e) {
    console.error("Failed to delete clinician from SharePoint", e);
  }
}

let _logsCache: MonthlyVisitLog[] | null = null;
let _logsCacheTime = 0;

export async function loadLogsAsync(
  forceRefresh = false,
): Promise<MonthlyVisitLog[]> {
  // Return cached data if available and not forced to refresh (cache valid for 5 minutes)
  if (
    _logsCache &&
    (!forceRefresh || Date.now() - _logsCacheTime < 4000) &&
    Date.now() - _logsCacheTime < 300000
  ) {
    return _logsCache;
  }

  let spLogs: MonthlyVisitLog[] = [];
  let spFetchSucceeded = false;
  try {
    const { fetchSharePointList, findDataColumn } =
      await import("./sharepoint");
    const items = await fetchSharePointList("MonthlyLogs");
    if (items && Array.isArray(items)) {
      spFetchSucceeded = true;
      const dataCol = await findDataColumn("MonthlyLogs");
      spLogs = items.map((l: any) => {
        // Parse from detected JSON column
        let parsed: any = {};
        const jsonStr = dataCol
          ? l[dataCol] || l.Data || l.LogData
          : l.Data || l.LogData;
        if (jsonStr) {
          try {
            parsed = JSON.parse(jsonStr);
          } catch (e) {}
        }
        return {
          id: l.id,
          clinicianId: parsed.clinicianId || l.Title,
          clinicianName: parsed.clinicianName || "",
          month: Number(parsed.month),
          year: Number(parsed.year),
          show: Number(parsed.show) || 0,
          noShow: Number(parsed.noShow) || 0,
          cancel: Number(parsed.cancel) || 0,
          lCancel: Number(parsed.lCancel) || 0,
          cCancel: Number(parsed.cCancel) || 0,
        };
      });
      console.log("[loadLogsAsync] SP logs loaded:", spLogs.length, "items");
    }
  } catch (e) {
    console.error("Failed to load logs from SharePoint", e);
  }

  let localLogs: MonthlyVisitLog[] = [];
  const saved = localStorage.getItem("cacts_logs");
  if (saved) {
    try {
      localLogs = JSON.parse(saved);
      console.log(
        "[loadLogsAsync] localStorage logs:",
        localLogs.length,
        "items",
      );
    } catch (e) {
      console.error("Failed to parse cacts_logs", e);
    }
  }

  let merged: MonthlyVisitLog[] = [];
  // Merge: PREFER SHAREPOINT data (it's the shared source of truth).
  // localStorage is only a fallback when SP is empty or fetch failed.
  // This ensures when one user makes a change, others see it on refresh.
  if (spLogs.length > 0) {
    const spByKey = new Map<string, MonthlyVisitLog>();
    for (const sl of spLogs) {
      spByKey.set(`${sl.clinicianId}||${sl.month}||${sl.year}`, sl);
    }
    // Add local-only logs that SP doesn't have (e.g., just saved locally, SP sync still in-flight)
    for (const ll of localLogs) {
      const key = `${ll.clinicianId}||${ll.month}||${ll.year}`;
      if (!spByKey.has(key)) {
        spByKey.set(key, ll);
      }
    }
    merged = Array.from(spByKey.values());
  } else {
    // SP empty — use local data
    merged = [...localLogs];
  }

  // Remap stale local_ IDs to current SP IDs using the clinicians cache.
  // CRITICAL: Use read-modify-write to avoid race condition with saveAndSyncDoc.
  // We re-read localStorage right before writing to avoid overwriting data that
  // saveAndSyncDoc may have written while we were awaiting the SharePoint fetch.
  if (_cliniciansCache && _cliniciansCache.length > 0) {
    const clinicianByLocalId = new Map<string, string>(); // oldId -> name
    const clinicianByName = new Map<string, string>(); // normalized name -> spId
    const normalizeName = (n: string) =>
      n.toLowerCase().replace(/[^a-z0-9]/g, "");

    for (const c of _cliniciansCache) {
      clinicianByName.set(normalizeName(c.name), c.id);
    }

    // Also check local clinicians for old IDs
    const savedClinicians = localStorage.getItem("cacts_clinicians");
    if (savedClinicians) {
      try {
        const localCl = JSON.parse(savedClinicians);
        for (const c of localCl) {
          if (c.id && c.id.startsWith("local_")) {
            clinicianByLocalId.set(c.id, c.name);
          }
        }
      } catch (e) {}
    }

    let logsChanged = false;
    for (const log of merged) {
      if (log.clinicianId && log.clinicianId.startsWith("local_")) {
        const clinicianName = clinicianByLocalId.get(log.clinicianId);
        if (clinicianName) {
          const spId = clinicianByName.get(normalizeName(clinicianName));
          if (spId && spId !== log.clinicianId) {
            log.clinicianId = spId;
            logsChanged = true;
          }
        }
      }
    }

    if (logsChanged) {
      // Read-modify-write: re-read localStorage to get the latest data before writing
      try {
        const currentRaw = localStorage.getItem("cacts_logs");
        if (currentRaw) {
          const currentLogs: MonthlyVisitLog[] = JSON.parse(currentRaw);
          for (const log of currentLogs) {
            if (
              log.clinicianId &&
              clinicianByName.has(
                normalizeName(clinicianByLocalId.get(log.clinicianId) || ""),
              )
            ) {
              const spId = clinicianByName.get(
                normalizeName(clinicianByLocalId.get(log.clinicianId) || ""),
              );
              if (spId && spId !== log.clinicianId) {
                log.clinicianId = spId;
              }
            }
          }
          localStorage.setItem("cacts_logs", JSON.stringify(currentLogs));
        } else {
          localStorage.setItem("cacts_logs", JSON.stringify(merged));
        }
      } catch (e) {
        console.error("Failed to remap log IDs", e);
      }
    }
  }

  // CRITICAL: Persist merged logs back to localStorage so they survive refreshes
  // and sign-out/sign-in cycles. Use read-modify-write to avoid race conditions.
  // SAFETY: Never overwrite localStorage with empty data — if the merge result
  // is empty but localStorage has data, keep localStorage (SP may be temporarily empty).
  try {
    const currentRaw = localStorage.getItem("cacts_logs");
    let toWrite = merged;
    if (currentRaw) {
      // Merge: prefer existing localStorage entries (they may be newer from saveAndSyncDoc)
      const currentLogs: MonthlyVisitLog[] = JSON.parse(currentRaw);
      const currentByKey = new Map<string, MonthlyVisitLog>();
      for (const log of currentLogs) {
        currentByKey.set(`${log.clinicianId}||${log.month}||${log.year}`, log);
      }
      // Add SP-only logs that aren't in localStorage
      for (const log of merged) {
        const key = `${log.clinicianId}||${log.month}||${log.year}`;
        if (!currentByKey.has(key)) {
          currentByKey.set(key, log);
        }
      }
      toWrite = Array.from(currentByKey.values());
    } else if (toWrite.length === 0) {
      // Both empty — nothing to write
      _logsCache = merged;
      _logsCacheTime = Date.now();
      return merged;
    }
    localStorage.setItem("cacts_logs", JSON.stringify(toWrite));
  } catch (e) {
    console.error("Failed to persist merged logs to localStorage", e);
  }

  _logsCache = merged;
  _logsCacheTime = Date.now();
  return merged;
}

export async function saveLogAsync(log: MonthlyVisitLog) {
  _logsCache = null;

  // NOTE: localStorage is managed by the caller (saveAndSyncDoc writes all logs at once).
  // This function ONLY handles SharePoint sync to avoid race conditions where
  // multiple concurrent calls read-modify-write localStorage and overwrite each other.
  const {
    updateSharePointItem,
    createSharePointItem,
    ensureDataColumn,
    buildDataFields,
  } = await import("./sharepoint");
  await ensureDataColumn("MonthlyLogs");
  const data = JSON.stringify({
    clinicianId: log.clinicianId,
    clinicianName: log.clinicianName || "",
    month: log.month,
    year: log.year,
    show: log.show,
    noShow: log.noShow,
    cancel: log.cancel,
    lCancel: log.lCancel,
    cCancel: log.cCancel,
  });
  const fields = await buildDataFields("MonthlyLogs", log.clinicianId, data);
  if (!fields) {
    throw new Error(
      "Could not save to SharePoint: no 'Data' column found on the MonthlyLogs list. An admin must add a 'Data' column (Multiple lines of text).",
    );
  }

  if (log.id && log.id.startsWith("local_")) {
    const res = await createSharePointItem("MonthlyLogs", fields);
    return res?.id || log.id;
  } else if (log.id && log.id.length > 0) {
    await updateSharePointItem("MonthlyLogs", log.id, fields);
    return log.id;
  } else {
    const res = await createSharePointItem("MonthlyLogs", fields);
    return res?.id;
  }
}

// Invalidate all module-level caches so the next load picks up fresh data
export function invalidateAllCaches() {
  _settingsCache = null;
  _cliniciansCache = null;
  _logsCache = null;
  _shortVisitsCache = null;
  _timeOffRequestsCache = null;
}

export async function deleteLogAsync(id: string) {
  if (!id) return;
  _logsCache = null;
  try {
    const { deleteSharePointItem } = await import("./sharepoint");
    if (!id.startsWith("local_")) {
      await deleteSharePointItem("MonthlyLogs", id);
    }
  } catch (e) {
    console.error("Failed to delete log from SharePoint", e);
  }
}

// Slot types for hourly availability: 9am–8pm (11 one-hour slots)
export type SlotType =
  "appointment" | "break" | "off" | "blocked" | "admin" | "office-hours";

// Time labels for the 11 hourly slots (9am through 8pm)
export const SLOT_TIMES = [
  "9:00 AM",
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "1:00 PM",
  "2:00 PM",
  "3:00 PM",
  "4:00 PM",
  "5:00 PM",
  "6:00 PM",
  "7:00 PM",
];

export interface DaySchedule {
  slots: number; // appointment slots per day
  biweekly: boolean; // true = works this day every other week
  availability?: SlotType[]; // per-hour availability (11 slots: 9am–8pm)
}

export interface ClinicianProfile {
  id: string;
  name: string;
  email?: string;
  hireDate: Date;
  employmentType: "Full-Time" | "Part-Time";
  workingDays: Record<string, boolean>;
  daySchedule?: Record<string, DaySchedule>; // per-day slots & bi-weekly pattern
  exemptHours: number; // Release time (exempt hours)
  adjustmentNote: string | null;
  isActive?: boolean;
  isAdmin?: boolean;
  autoAdded?: boolean; // true if auto-created from attendance report import
  timeOffTaken?: TimeOffDateEntry[]; // previously taken time off dates
  lastLogin?: string; // ISO timestamp of last login
}

export interface TimeOffDateEntry {
  date: string; // YYYY-MM-DD
  type: "full" | "half";
  source: "PLAWA" | "Employer PTO" | "Unpaid";
}

export interface MonthlyVisitLog {
  id: string;
  clinicianId: string;
  clinicianName?: string; // stored for name-based fallback matching when IDs change
  month: number; // 0-11
  year: number;
  show: number;
  noShow: number;
  cancel: number;
  lCancel: number; // late cancel
  cCancel: number; // clinic cancel
}
export interface ImportedDocument {
  id: string;
  filename: string;
  uploadDate: string;
  month: number;
  year: number;
  reportStartDate?: string; // ISO date — first day of report period
  reportEndDate?: string; // ISO date — last day of report period
  data: {
    clinicianName: string;
    clinicianId: string | null;
    month: number;
    year: number;
    show: number;
    noShow: number;
    cancel: number;
    lCancel: number;
    cCancel: number;
  }[];
}

// ── Weekly Wrap-Up Short Visits ──
// Loads submissions from the WeeklyWrapUps SharePoint list (written by the other app),
// and aggregates short visits by clinician name + month/year.
// Also merges manual short visit details from GlobalSettings.

export interface ShortVisitMonthly {
  clinicianName: string;
  month: number; // 0-11
  year: number;
  shortVisits: number; // raw count of short visits
  visitEquivalent: number; // weighted: 30min=0.5, 45min=0.75 of a full 60-min visit
  details: ShortVisitDetail[]; // individual entries for drill-down
}

let _shortVisitsCache: ShortVisitMonthly[] | null = null;
let _shortVisitsCacheTime = 0;

export async function loadShortVisitsAsync(
  forceRefresh = false,
): Promise<ShortVisitMonthly[]> {
  if (
    _shortVisitsCache &&
    (!forceRefresh || Date.now() - _shortVisitsCacheTime < 4000) &&
    Date.now() - _shortVisitsCacheTime < 300000
  ) {
    return _shortVisitsCache;
  }

  try {
    const { fetchWeeklyWrapUps } = await import("./sharepoint");
    const submissions = await fetchWeeklyWrapUps();

    // Aggregate by clinician name + month/year, preserving individual details
    const map = new Map<string, ShortVisitMonthly>();
    for (const sub of submissions) {
      if (!sub.weekEnding) continue;
      const [yStr, mStr] = sub.weekEnding.split("-");
      const year = Number(yStr);
      const month = Number(mStr) - 1; // 0-indexed
      if (isNaN(year) || isNaN(month)) continue;

      const key = `${sub.clinicianName}||${month}||${year}`;
      let existing = map.get(key);
      if (!existing) {
        existing = {
          clinicianName: sub.clinicianName,
          month,
          year,
          shortVisits: 0,
          visitEquivalent: 0,
          details: [],
        };
        map.set(key, existing);
      }
      for (const sv of sub.shortVisits) {
        const detail: ShortVisitDetail = {
          id: "wrapup_" + Math.random().toString(36).substr(2, 9),
          clinicianName: sub.clinicianName,
          clientIdentifier: sv.clientIdentifier || "",
          date: sv.date || sub.weekEnding,
          duration: sv.duration.includes("45") ? "45 minutes" : "30 minutes",
          month,
          year,
          source: "weekly-wrapup",
        };
        existing.details.push(detail);
        existing.shortVisits += 1;
        existing.visitEquivalent += shortVisitEquivalent(detail.duration);
      }
    }

    // Merge manual short visit details from GlobalSettings
    try {
      const s = await loadSettingsAsync(false);
      if (s.manualShortVisitDetails && s.manualShortVisitDetails.length > 0) {
        for (const d of s.manualShortVisitDetails) {
          const key = `${d.clinicianName}||${d.month}||${d.year}`;
          let existing = map.get(key);
          if (!existing) {
            existing = {
              clinicianName: d.clinicianName,
              month: d.month,
              year: d.year,
              shortVisits: 0,
              visitEquivalent: 0,
              details: [],
            };
            map.set(key, existing);
          }
          existing.details.push(d);
          existing.shortVisits += 1;
          existing.visitEquivalent += shortVisitEquivalent(d.duration);
        }
        console.log(
          "[loadShortVisitsAsync] Merged",
          s.manualShortVisitDetails.length,
          "manual short visit details",
        );
      }
      // Also merge legacy manualShortVisits (count-based) for backward compat
      if (s.manualShortVisits && s.manualShortVisits.length > 0) {
        for (const msv of s.manualShortVisits) {
          const key = `${msv.clinicianName}||${msv.month}||${msv.year}`;
          let existing = map.get(key);
          if (!existing) {
            existing = {
              clinicianName: msv.clinicianName,
              month: msv.month,
              year: msv.year,
              shortVisits: 0,
              visitEquivalent: 0,
              details: [],
            };
            map.set(key, existing);
          }
          existing.shortVisits += msv.count;
          existing.visitEquivalent += msv.count * 0.5; // assume 30 min for legacy entries
        }
      }
    } catch (e) {
      console.error(
        "[loadShortVisitsAsync] Failed to merge manual short visits",
        e,
      );
    }

    const result = Array.from(map.values());
    console.log(
      "[loadShortVisitsAsync] Aggregated",
      result.length,
      "month-clinician entries",
    );
    _shortVisitsCache = result;
    _shortVisitsCacheTime = Date.now();
    return result;
  } catch (e) {
    console.error("Failed to load short visits", e);
    return [];
  }
}

export function invalidateShortVisitsCache() {
  _shortVisitsCache = null;
}

// Save a manual short visit detail to GlobalSettings
export async function saveManualShortVisitDetail(
  detail: ShortVisitDetail,
): Promise<void> {
  const settings = await loadSettingsAsync(false);
  const details = settings.manualShortVisitDetails || [];
  const idx = details.findIndex((d) => d.id === detail.id);
  if (idx >= 0) details[idx] = detail;
  else details.push(detail);
  await saveSettingsAsync({ ...settings, manualShortVisitDetails: details });
  invalidateShortVisitsCache();
}

// Delete a manual short visit detail from GlobalSettings
export async function deleteManualShortVisitDetail(id: string): Promise<void> {
  const settings = await loadSettingsAsync(false);
  const details = (settings.manualShortVisitDetails || []).filter(
    (d) => d.id !== id,
  );
  await saveSettingsAsync({ ...settings, manualShortVisitDetails: details });
  invalidateShortVisitsCache();
}
export interface ImportedDocument {
  id: string;
  filename: string;
  uploadDate: string;
  month: number;
  year: number;
  reportStartDate?: string;
  reportEndDate?: string;
  data: {
    clinicianName: string;
    clinicianId: string | null;
    month: number;
    year: number;
    show: number;
    noShow: number;
    cancel: number;
    lCancel: number;
    cCancel: number;
  }[];
}

let _importsCache: ImportedDocument[] | null = null;
let _importsCacheTime = 0;

export async function loadImportsAsync(
  forceRefresh = false,
): Promise<ImportedDocument[]> {
  // Return cached data if available and not forced to refresh (cache valid for 5 minutes)
  if (
    _importsCache &&
    (!forceRefresh || Date.now() - _importsCacheTime < 4000) &&
    Date.now() - _importsCacheTime < 300000
  ) {
    return _importsCache;
  }

  let spImports: ImportedDocument[] = [];
  try {
    const { fetchSharePointList, findDataColumn } =
      await import("./sharepoint");
    const items = await fetchSharePointList("ImportedReports");
    if (items.length > 0) {
      const dataCol = await findDataColumn("ImportedReports");
      spImports = items.map((doc: any) => {
        // Parse from detected JSON column
        let parsed: any = {};
        const jsonStr = dataCol
          ? doc[dataCol] || doc.Data || doc.ImportData || doc.ClinicianIds
          : doc.Data || doc.ImportData || doc.ClinicianIds;
        if (jsonStr) {
          try {
            parsed = JSON.parse(jsonStr);
          } catch (e) {}
        }
        return {
          id: doc.id,
          filename: parsed.filename || doc.Title || "Unknown",
          uploadDate: parsed.uploadDate || new Date().toISOString(),
          month: Number(parsed.month) || 0,
          year: Number(parsed.year) || new Date().getFullYear(),
          reportStartDate: parsed.reportStartDate || undefined,
          reportEndDate: parsed.reportEndDate || undefined,
          data: parsed.data || [],
        };
      });
    }
  } catch (e) {
    console.error("Failed to load imports from SharePoint", e);
  }

  let localImports: ImportedDocument[] = [];
  const saved = localStorage.getItem("cacts_imports");
  if (saved) {
    try {
      localImports = JSON.parse(saved);
    } catch (e) {}
  }

  // Merge: PREFER SHAREPOINT data (shared source of truth).
  // Only add local-only imports that SP doesn't have yet.
  let finalMerged: ImportedDocument[];
  if (spImports.length > 0) {
    finalMerged = [...spImports];
    for (const li of localImports) {
      if (
        !finalMerged.find(
          (i) =>
            i.filename === li.filename &&
            i.month === li.month &&
            i.year === li.year,
        )
      ) {
        finalMerged.push(li);
        saveImportAsync(li).catch((e) =>
          console.error("Auto-migrate failed", e),
        );
      }
    }
  } else {
    finalMerged = [...localImports];
  }

  // SAFETY: Never overwrite localStorage with empty data if we have local data.
  if (finalMerged.length === 0 && localImports.length > 0) {
    finalMerged = localImports;
  }
  // CRITICAL: Use read-modify-write to avoid race condition.
  try {
    const currentRaw = localStorage.getItem("cacts_imports");
    if (!currentRaw || JSON.stringify(finalMerged) !== currentRaw) {
      localStorage.setItem("cacts_imports", JSON.stringify(finalMerged));
    }
  } catch (e) {
    localStorage.setItem("cacts_imports", JSON.stringify(finalMerged));
  }
  _importsCache = finalMerged;
  _importsCacheTime = Date.now();
  return finalMerged;
}

export async function saveImportAsync(doc: ImportedDocument) {
  _importsCache = null;
  const {
    updateSharePointItem,
    createSharePointItem,
    ensureDataColumn,
    buildDataFields,
  } = await import("./sharepoint");
  await ensureDataColumn("ImportedReports");
  const data = JSON.stringify({
    filename: doc.filename,
    uploadDate: doc.uploadDate,
    month: doc.month,
    year: doc.year,
    reportStartDate: doc.reportStartDate || null,
    reportEndDate: doc.reportEndDate || null,
    data: doc.data,
  });
  const fields = await buildDataFields("ImportedReports", doc.filename, data);
  if (!fields) {
    throw new Error(
      "Could not save to SharePoint: no 'Data' column found on the ImportedReports list. An admin must add a 'Data' column (Multiple lines of text).",
    );
  }

  if (doc.id && doc.id.startsWith("local_")) {
    const res = await createSharePointItem("ImportedReports", fields);
    return res?.id || doc.id;
  } else if (doc.id && doc.id.length > 0) {
    await updateSharePointItem("ImportedReports", doc.id, fields);
    return doc.id;
  } else {
    const res = await createSharePointItem("ImportedReports", fields);
    return res?.id;
  }
}

export async function deleteImportAsync(id: string) {
  if (!id) return;
  _importsCache = null;
  try {
    const { deleteSharePointItem } = await import("./sharepoint");
    if (!id.startsWith("local_")) {
      await deleteSharePointItem("ImportedReports", id);
    }
  } catch (e) {
    console.error("Failed to delete import from SharePoint", e);
  }
}

// Get the latest report end date from all imported documents.
// This is used as the "as of" date for pace calculations so that
// remaining weeks/days reflect the most recent attendance report.
export function getLatestReportEndDate(
  imports: ImportedDocument[],
): Date | null {
  let latest: Date | null = null;
  for (const doc of imports) {
    // Prefer explicit reportEndDate, fall back to last day of the report month/year
    let d: Date | null = null;
    if (doc.reportEndDate) {
      d = new Date(doc.reportEndDate);
    } else if (doc.reportStartDate) {
      // If only start date, use end of that month
      const s = new Date(doc.reportStartDate);
      d = new Date(s.getFullYear(), s.getMonth() + 1, 0); // last day of start month
    } else {
      // Fallback: last day of doc.month/doc.year
      d = new Date(doc.year, doc.month + 1, 0);
    }
    if (d && !isNaN(d.getTime())) {
      if (!latest || d.getTime() > latest.getTime()) {
        latest = d;
      }
    }
  }
  // Clamp: as-of date can never be later than today
  if (latest) {
    const now = new Date();
    if (latest.getTime() > now.getTime()) {
      latest = new Date(now);
    }
  }
  return latest;
}

// ── Time Off Requests ──
export interface TimeOffRequest {
  id: string;
  clinicianId: string;
  clinicianName: string;
  dates: { date: string; type: "full" | "half" }[];
  source: "PLAWA" | "Employer PTO" | "Unpaid";
  reason: string;
  status: "Pending" | "Approved" | "Denied";
  submittedDate: string;
  reviewedBy?: string;
  reviewedDate?: string;
  adminNotes?: string;
}

let _timeOffRequestsCache: TimeOffRequest[] | null = null;
let _timeOffRequestsCacheTime = 0;

export async function loadTimeOffRequestsAsync(
  forceRefresh = false,
): Promise<TimeOffRequest[]> {
  if (
    _timeOffRequestsCache &&
    (!forceRefresh || Date.now() - _timeOffRequestsCacheTime < 4000) &&
    Date.now() - _timeOffRequestsCacheTime < 300000
  ) {
    return _timeOffRequestsCache;
  }

  let spRequests: TimeOffRequest[] = [];
  try {
    const { fetchSharePointList, findDataColumn } =
      await import("./sharepoint");
    const items = await fetchSharePointList("TimeOffRequests");
    if (items && Array.isArray(items)) {
      const dataCol = await findDataColumn("TimeOffRequests");
      spRequests = items.map((r: any) => {
        let parsed: any = {};
        const jsonStr = dataCol
          ? r[dataCol] || r.Data || r.RequestData
          : r.Data || r.RequestData;
        if (jsonStr) {
          try {
            parsed = JSON.parse(jsonStr);
          } catch (e) {}
        }
        return {
          id: r.id,
          clinicianId: parsed.clinicianId || "",
          clinicianName: parsed.clinicianName || r.Title || "",
          dates: parsed.dates || [],
          source: parsed.source || "PLAWA",
          reason: parsed.reason || "",
          status: parsed.status || "Pending",
          submittedDate: parsed.submittedDate || "",
          reviewedBy: parsed.reviewedBy,
          reviewedDate: parsed.reviewedDate,
          adminNotes: parsed.adminNotes,
        } as TimeOffRequest;
      });
    }
  } catch (e) {
    console.error("Failed to load time off requests from SharePoint", e);
  }

  let localRequests: TimeOffRequest[] = [];
  const saved = localStorage.getItem("cacts_timeoff_requests");
  if (saved) {
    try {
      localRequests = JSON.parse(saved);
    } catch (e) {}
  }

  // Merge: prefer SharePoint, add local-only
  let merged: TimeOffRequest[];
  if (spRequests.length > 0) {
    const spIds = new Set(spRequests.map((r) => r.id));
    merged = [...spRequests, ...localRequests.filter((r) => !spIds.has(r.id))];
  } else {
    merged = [...localRequests];
  }

  // Safety: don't overwrite local with empty
  if (merged.length === 0 && localRequests.length > 0) merged = localRequests;

  try {
    localStorage.setItem("cacts_timeoff_requests", JSON.stringify(merged));
  } catch (e) {}
  _timeOffRequestsCache = merged;
  _timeOffRequestsCacheTime = Date.now();
  return merged;
}

export async function saveTimeOffRequestAsync(
  req: TimeOffRequest,
): Promise<string | undefined> {
  _timeOffRequestsCache = null;
  // Update localStorage
  try {
    const saved = localStorage.getItem("cacts_timeoff_requests");
    let list: TimeOffRequest[] = saved ? JSON.parse(saved) : [];
    const idx = list.findIndex((r) => r.id === req.id);
    if (idx >= 0) list[idx] = req;
    else list.push(req);
    localStorage.setItem("cacts_timeoff_requests", JSON.stringify(list));
  } catch (e) {}

  // Sync to SharePoint
  try {
    const {
      updateSharePointItem,
      createSharePointItem,
      ensureDataColumn,
      buildDataFields,
    } = await import("./sharepoint");
    await ensureDataColumn("TimeOffRequests");
    const data = JSON.stringify({
      clinicianId: req.clinicianId,
      clinicianName: req.clinicianName,
      dates: req.dates,
      source: req.source,
      reason: req.reason,
      status: req.status,
      submittedDate: req.submittedDate,
      reviewedBy: req.reviewedBy,
      reviewedDate: req.reviewedDate,
      adminNotes: req.adminNotes,
    });
    const fields = await buildDataFields(
      "TimeOffRequests",
      req.clinicianName,
      data,
    );
    if (!fields) return req.id;

    if (req.id && req.id.startsWith("local_")) {
      const res = await createSharePointItem("TimeOffRequests", fields);
      const newId = res?.id || req.id;
      // Update localStorage with new SP ID
      try {
        const saved = localStorage.getItem("cacts_timeoff_requests");
        let list: TimeOffRequest[] = saved ? JSON.parse(saved) : [];
        const idx = list.findIndex((r) => r.id === req.id);
        if (idx >= 0) {
          list[idx].id = newId;
          localStorage.setItem("cacts_timeoff_requests", JSON.stringify(list));
        }
      } catch (e) {}
      return newId;
    } else if (req.id && req.id.length > 0) {
      await updateSharePointItem("TimeOffRequests", req.id, fields);
      return req.id;
    } else {
      const res = await createSharePointItem("TimeOffRequests", fields);
      return res?.id;
    }
  } catch (e: any) {
    console.error(
      "Failed to save time off request to SharePoint:",
      e?.message || e,
    );
    return req.id;
  }
}

export async function deleteTimeOffRequestAsync(id: string) {
  _timeOffRequestsCache = null;
  try {
    const saved = localStorage.getItem("cacts_timeoff_requests");
    if (saved) {
      let list: TimeOffRequest[] = JSON.parse(saved);
      list = list.filter((r) => r.id !== id);
      localStorage.setItem("cacts_timeoff_requests", JSON.stringify(list));
    }
  } catch (e) {}
  try {
    const { deleteSharePointItem } = await import("./sharepoint");
    if (id && !id.startsWith("local_")) {
      await deleteSharePointItem("TimeOffRequests", id);
    }
  } catch (e) {
    console.error("Failed to delete time off request from SharePoint", e);
  }
}

// Helper: For new hires, the proration start date is exactly 3 calendar months
// after their hire date, on the same day of the month.
// e.g., hired Jan 15 → 3 months later is Apr 15 → start counting from Apr 15.
function getProbationStartDate(hireDate: Date): Date {
  return addMonths(hireDate, 3);
}

// Helper: Get the proration start date for a clinician.
// Established employees (hired before the fiscal year) count from Jan 1 — no ramp-up.
// Only NEW employees get a ramp-up: they count from their probation start date
// (exactly 3 calendar months after their hire date).
function getProrationStartDate(
  profile: ClinicianProfile,
  currentDate: Date = new Date(),
): Date {
  const { startDate } = getCurrentFiscalYearBounds(currentDate);
  const hireDate = startOfDay(profile.hireDate);

  // Established employee (hired before this FY): count from Jan 1.
  if (isBefore(hireDate, startDate)) {
    return startDate;
  }

  // New hire (including part-timers hired mid-year): count from probation start.
  // For part-timers hired mid-year, probation start is still the right baseline.
  return getProbationStartDate(hireDate);
}

// 1. Fiscal Year (calendar year: Jan 1 – Dec 31)
export function getCurrentFiscalYearBounds(currentDate: Date = new Date()) {
  const year = currentDate.getFullYear();

  const startDate = new Date(year, 0, 1); // Jan 1
  const endDate = new Date(year, 11, 31); // Dec 31

  return { startDate, endDate, name: `FY${year}` };
}

// 1. Effective Requirement
export function getEffectiveRequirement(
  profile: ClinicianProfile,
  settings: GlobalSettings,
): number {
  let baseRequirement = settings.standardRequirement;
  if (profile.employmentType === "Part-Time") {
    baseRequirement = settings.partTimeRequirement;
  }

  // Release time that admins enter is weekly, so we multiply by 48 weeks
  return Math.max(0, baseRequirement - (profile.exemptHours || 0) * 48);
}

// 2. Proration for Hire Date
export function getProratedRequirement(
  profile: ClinicianProfile,
  currentDate: Date = new Date(),
  settings: GlobalSettings,
): number {
  const effectiveReq = getEffectiveRequirement(profile, settings);
  const { startDate, endDate } = getCurrentFiscalYearBounds(currentDate);
  const hireDate = startOfDay(profile.hireDate);

  if (isAfter(hireDate, endDate)) {
    return 0; // Hired after FY ends
  }

  const prorationStartDate = getProrationStartDate(profile, currentDate);

  if (isAfter(prorationStartDate, endDate)) {
    return 0;
  }

  // Weeks remaining in fiscal year from proration start date
  const daysRemaining = differenceInDays(endDate, prorationStartDate) + 1;
  const weeksRemaining = daysRemaining / 7;

  return Math.round(effectiveReq * (weeksRemaining / 52));
}

// 3. 90-Day Ramp Period / Grace Period
export function getOnboardingStatus(
  profile: ClinicianProfile,
  currentDate: Date = new Date(),
) {
  const hireDate = startOfDay(profile.hireDate);
  const { startDate } = getCurrentFiscalYearBounds(currentDate);

  // Only NEW employees go through onboarding (3 calendar months from hire date).
  // Established employees (hired before this fiscal year) are never onboarding.
  let onboardingEndDate: Date;
  if (isBefore(hireDate, startDate)) {
    // Established — already onboarded; set end date in the past so isOnboarding is false.
    onboardingEndDate = new Date(startDate);
    onboardingEndDate.setDate(onboardingEndDate.getDate() - 1);
  } else {
    onboardingEndDate = addMonths(hireDate, 3);
  }

  const isOnboarding = isBefore(currentDate, onboardingEndDate);

  return { isOnboarding, onboardingEndDate };
}

// 3b. Ramp-up period: for established employees, Dec 1 → Feb 28/29 (before Mar 1).
// For new hires, the period from FY start through the day before their probation start date.
// Part-timers have NO ramp-up period.
export function getRampUpEndDate(
  profile: ClinicianProfile,
  currentDate: Date = new Date(),
): Date {
  const { startDate } = getCurrentFiscalYearBounds(currentDate);
  const hireDate = startOfDay(profile.hireDate);

  // Only NEW employees have a ramp-up period.
  // Established employees (hired before this FY) have NO ramp-up —
  // ramp-up end is set before the FY start so earnedDuringRampUp = 0.
  if (isBefore(hireDate, startDate)) {
    return addDays(startDate, -1); // day before Jan 1 → no ramp-up
  }

  // New hire (full- or part-time): ramp-up ends the day before probation start
  const probStart = getProbationStartDate(hireDate);
  return addDays(probStart, -1);
}

// 4. Total Earned — Full Fiscal Year (Jan 1 - Dec 31)
// Used for bonus consideration. Counts ALL visits in the fiscal year.
export function getTotalEarned(
  logs: MonthlyVisitLog[],
  profile: ClinicianProfile,
  currentDate: Date = new Date(),
): number {
  const { startDate, endDate } = getCurrentFiscalYearBounds(currentDate);

  const startMonth = startDate.getMonth();
  const startYear = startDate.getFullYear();
  const endMonth = endDate.getMonth();
  const endYear = endDate.getFullYear();

  let total = 0;
  for (const log of logs) {
    const isAfterStart =
      log.year > startYear ||
      (log.year === startYear && log.month >= startMonth);
    const isBeforeEnd =
      log.year < endYear || (log.year === endYear && log.month <= endMonth);

    if (isAfterStart && isBeforeEnd) {
      total += log.show;
    }
  }
  return total;
}

// 4b. Total Earned Since Proration Start
// Only counts visits from Jan 1 (established employees) or hire date + 3 months (new hires).
// Used for requirement tracking / hours of care scorecard.
export function getTotalEarnedSinceProration(
  logs: MonthlyVisitLog[],
  profile: ClinicianProfile,
  currentDate: Date = new Date(),
): number {
  const { startDate, endDate } = getCurrentFiscalYearBounds(currentDate);
  const hireDate = startOfDay(profile.hireDate);

  const prorationStartDate = getProrationStartDate(profile, currentDate);

  const startMonth = prorationStartDate.getMonth();
  const startYear = prorationStartDate.getFullYear();
  const endMonth = endDate.getMonth();
  const endYear = endDate.getFullYear();

  let total = 0;
  for (const log of logs) {
    const isAfterStart =
      log.year > startYear ||
      (log.year === startYear && log.month >= startMonth);
    const isBeforeEnd =
      log.year < endYear || (log.year === endYear && log.month <= endMonth);

    if (isAfterStart && isBeforeEnd) {
      total += log.show;
    }
  }
  return total;
}

// 4c. Earned during ramp-up period (new hires only; before probation start)
export function getEarnedDuringRampUp(
  logs: MonthlyVisitLog[],
  profile: ClinicianProfile,
  currentDate: Date = new Date(),
): number {
  const { startDate, endDate } = getCurrentFiscalYearBounds(currentDate);
  const rampUpEnd = getRampUpEndDate(profile, currentDate);

  const startMonth = startDate.getMonth();
  const startYear = startDate.getFullYear();
  const endMonth = rampUpEnd.getMonth();
  const endYear = rampUpEnd.getFullYear();

  let total = 0;
  for (const log of logs) {
    const isAfterStart =
      log.year > startYear ||
      (log.year === startYear && log.month >= startMonth);
    const isBeforeEnd =
      log.year < endYear || (log.year === endYear && log.month <= endMonth);
    if (isAfterStart && isBeforeEnd) {
      total += log.show;
    }
  }
  return total;
}

// 5. Visits Remaining — uses earned visits since proration start (March 1)
export function getVisitsRemaining(
  profile: ClinicianProfile,
  logs: MonthlyVisitLog[],
  currentDate: Date = new Date(),
  settings: GlobalSettings,
): number {
  const prorated = getProratedRequirement(profile, currentDate, settings);
  const earned = getTotalEarnedSinceProration(logs, profile, currentDate);
  return Math.max(0, prorated - earned);
}

// 6. Working Days Remaining
// asOfDate: if provided, use this date instead of "last day of previous month"
// (e.g., the end date of the latest attendance report)
export function getWorkingDaysRemaining(
  currentDate: Date = new Date(),
  profile: ClinicianProfile,
  settings: GlobalSettings,
  asOfDate?: Date | null,
): number {
  const { startDate, endDate } = getCurrentFiscalYearBounds(currentDate);
  const hireDate = startOfDay(profile.hireDate);

  const prorationStartDate = getProrationStartDate(profile, currentDate);

  // Use asOfDate if provided, otherwise last day of previous month
  let today: Date;
  if (asOfDate && !isNaN(asOfDate.getTime())) {
    today = new Date(asOfDate);
  } else {
    today = new Date(currentDate.getFullYear(), currentDate.getMonth(), 0);
  }
  // Clamp: as-of date can never be later than today
  const realNow = new Date();
  if (today.getTime() > realNow.getTime()) {
    today = new Date(realNow);
  }
  if (isBefore(today, prorationStartDate)) {
    today = prorationStartDate;
  }

  if (isAfter(today, endDate)) return 0;

  let days = 0;
  let current = new Date(today);

  const dayNames = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ];
  const holidayDates = new Set((settings.holidays || []).map((h) => h.date));

  while (
    isBefore(current, endDate) ||
    current.getTime() === endDate.getTime()
  ) {
    const dayOfWeek = current.getDay();
    const dayName = dayNames[dayOfWeek];

    const isOfficeOpen = settings.officeWorkDays
      ? settings.officeWorkDays[dayName]
      : true;
    const isClinicianWorking = profile.workingDays
      ? profile.workingDays[dayName]
      : false;
    const dateString = format(current, "yyyy-MM-dd");
    const isHoliday = holidayDates.has(dateString);

    if (isOfficeOpen && isClinicianWorking && !isHoliday) {
      const daySched = profile.daySchedule?.[dayName];
      const isBiweekly = daySched?.biweekly ?? false;
      days += isBiweekly ? 0.5 : 1;
    }

    current = addDays(current, 1);
  }

  return days;
}

// 7. Weeks Remaining
// asOfDate: if provided, use this date instead of "last day of previous month"
export function getWeeksRemaining(
  currentDate: Date = new Date(),
  profile?: ClinicianProfile,
  asOfDate?: Date | null,
): number {
  const { startDate, endDate } = getCurrentFiscalYearBounds(currentDate);
  let today: Date;
  if (asOfDate && !isNaN(asOfDate.getTime())) {
    today = new Date(asOfDate);
  } else {
    // Use last day of previous month instead of today for calculations
    today = new Date(currentDate.getFullYear(), currentDate.getMonth(), 0);
  }
  // Clamp: as-of date can never be later than today
  const realNow = new Date();
  if (today.getTime() > realNow.getTime()) {
    today = new Date(realNow);
  }

  if (profile) {
    const prorationStartDate = getProrationStartDate(profile, currentDate);
    if (isBefore(today, prorationStartDate)) {
      today = prorationStartDate;
    }
  }

  if (isAfter(today, endDate)) return 0;

  return differenceInDays(endDate, today) / 7;
}

// 8 & 9. Pace and On-Track Status
// Part-timers are evaluated on weekly pace: min 8 visits/week, max 16.
// They have no yearly requirement — status is "On Pace" if averaging >= 8/week.
export function getPaceAndStatus(
  profile: ClinicianProfile,
  logs: MonthlyVisitLog[],
  currentDate: Date = new Date(),
  settings: GlobalSettings,
  asOfDate?: Date | null,
) {
  // Defensive: ensure hireDate is valid
  if (!profile.hireDate || isNaN(profile.hireDate.getTime())) {
    profile = { ...profile, hireDate: new Date("2000-01-01") };
  }
  if (!settings || !settings.officeWorkDays) {
    settings = { ...defaultSettings, ...(settings || {}) };
  }
  const { isOnboarding, onboardingEndDate } = getOnboardingStatus(
    profile,
    currentDate,
  );
  const visitsRemaining = getVisitsRemaining(
    profile,
    logs,
    currentDate,
    settings,
  );
  const workingDaysRemaining = getWorkingDaysRemaining(
    currentDate,
    profile,
    settings,
    asOfDate,
  );
  const weeksRemaining = getWeeksRemaining(currentDate, profile, asOfDate);
  const effectiveReq = getEffectiveRequirement(profile, settings);

  const visitsPerWorkingDayNeeded =
    workingDaysRemaining > 0 ? visitsRemaining / workingDaysRemaining : 0;
  const visitsPerWeekNeeded =
    weeksRemaining > 0 ? visitsRemaining / weeksRemaining : 0;
  const targetPace = effectiveReq / 48;

  let status:
    | "Onboarding"
    | "On Pace"
    | "Off-Pace"
    | "Behind"
    | "Requirement Met"
    | "Inactive" = "On Pace";

  if (profile.isActive === false) {
    status = "Inactive";
  } else if (profile.employmentType === "Part-Time") {
    // Part-timers: weekly pace evaluation (min 8, max 16 per week)
    // Calculate actual average visits per week from logs since FY start
    const { startDate, endDate } = getCurrentFiscalYearBounds(currentDate);
    const startMonth = startDate.getMonth();
    const startYear = startDate.getFullYear();
    let totalVisits = 0;
    let monthsWorked = 0;
    for (const log of logs) {
      const isAfterStart =
        log.year > startYear ||
        (log.year === startYear && log.month >= startMonth);
      if (isAfterStart) {
        totalVisits += log.show;
        monthsWorked++;
      }
    }
    const weeksElapsed = Math.max(1, monthsWorked * 4.33); // avg weeks per month
    const avgVisitsPerWeek = totalVisits / weeksElapsed;

    if (isOnboarding) {
      status = "Onboarding";
    } else if (avgVisitsPerWeek >= 8) {
      status = "On Pace";
    } else {
      status = "Off-Pace";
    }
  } else if (visitsRemaining <= 0) {
    status = "Requirement Met";
  } else if (isOnboarding) {
    status = "Onboarding";
  } else {
    status = visitsPerWeekNeeded > targetPace ? "Behind" : "On Pace";
  }

  return {
    visitsPerWorkingDayNeeded,
    visitsPerWeekNeeded,
    status,
    isOnboarding,
    onboardingEndDate,
  };
}

// Helper: Get total appointment slots per week for a clinician
// If hourly availability is set, count only "appointment" type slots.
// Otherwise fall back to the day-level slots number.
export function getWeeklySlots(profile: ClinicianProfile): number {
  const days = [
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
  ];
  let total = 0;
  for (const day of days) {
    if (profile.workingDays?.[day]) {
      const sched = profile.daySchedule?.[day];
      const biweekly = sched?.biweekly ?? false;
      let daySlots: number;
      if (sched?.availability && Array.isArray(sched.availability)) {
        daySlots = sched.availability.filter((s) => s === "appointment").length;
      } else {
        daySlots = sched?.slots ?? 8;
      }
      total += biweekly ? daySlots * 0.5 : daySlots;
    }
  }
  return total;
}

// Helper: Get total available appointment slots remaining in fiscal year
export function getSlotsRemaining(
  currentDate: Date,
  profile: ClinicianProfile,
  settings: GlobalSettings,
): number {
  const { startDate, endDate } = getCurrentFiscalYearBounds(currentDate);
  const hireDate = startOfDay(profile.hireDate);

  const prorationStartDate = getProrationStartDate(profile, currentDate);

  let today = new Date(currentDate.getFullYear(), currentDate.getMonth(), 0);
  if (isBefore(today, prorationStartDate)) {
    today = prorationStartDate;
  }
  if (isAfter(today, endDate)) return 0;

  let totalSlots = 0;
  let current = new Date(today);

  const dayNames = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ];
  const holidayDates = new Set((settings.holidays || []).map((h) => h.date));

  while (
    isBefore(current, endDate) ||
    current.getTime() === endDate.getTime()
  ) {
    const dayOfWeek = current.getDay();
    const dayName = dayNames[dayOfWeek];

    const isOfficeOpen = settings.officeWorkDays
      ? settings.officeWorkDays[dayName]
      : true;
    const isClinicianWorking = profile.workingDays
      ? profile.workingDays[dayName]
      : false;
    const dateString = format(current, "yyyy-MM-dd");
    const isHoliday = holidayDates.has(dateString);

    if (isOfficeOpen && isClinicianWorking && !isHoliday) {
      const daySched = profile.daySchedule?.[dayName];
      const isBiweekly = daySched?.biweekly ?? false;
      let daySlots: number;
      if (daySched?.availability && Array.isArray(daySched.availability)) {
        daySlots = daySched.availability.filter(
          (s) => s === "appointment",
        ).length;
      } else {
        daySlots = daySched?.slots ?? 8;
      }
      totalSlots += isBiweekly ? daySlots * 0.5 : daySlots;
    }

    current = addDays(current, 1);
  }

  return Math.round(totalSlots);
}

export function getClinicianStats(
  profile: ClinicianProfile,
  logs: MonthlyVisitLog[],
  currentDate: Date = new Date(),
  settings: GlobalSettings,
  asOfDate?: Date | null,
) {
  // Defensive: ensure hireDate is valid, default to 2000-01-01 if not
  if (!profile.hireDate || isNaN(profile.hireDate.getTime())) {
    profile = { ...profile, hireDate: new Date("2000-01-01") };
  }
  // Defensive: ensure settings has required fields
  if (!settings || !settings.officeWorkDays) {
    settings = { ...defaultSettings, ...(settings || {}) };
  }
  const effectiveReq = getEffectiveRequirement(profile, settings);
  const proratedReq = getProratedRequirement(profile, currentDate, settings);
  const totalEarnedSinceProration = getTotalEarnedSinceProration(
    logs,
    profile,
    currentDate,
  );
  const totalEarned = getTotalEarned(logs, profile, currentDate); // Full FY for bonus consideration
  const earnedDuringRampUp = getEarnedDuringRampUp(logs, profile, currentDate);
  const visitsRemaining = getVisitsRemaining(
    profile,
    logs,
    currentDate,
    settings,
  );
  const workingDaysRemaining = getWorkingDaysRemaining(
    currentDate,
    profile,
    settings,
    asOfDate,
  );
  const weeksRemaining = getWeeksRemaining(currentDate, profile, asOfDate);
  const weeklySlots = getWeeklySlots(profile);
  const slotsRemaining = getSlotsRemaining(currentDate, profile, settings);
  const pace = getPaceAndStatus(profile, logs, currentDate, settings, asOfDate);

  return {
    effectiveReq,
    proratedReq,
    totalEarned: totalEarnedSinceProration, // For requirement tracking (since ramp-up end)
    totalEarnedFullFY: totalEarned, // Full fiscal year for bonus consideration
    earnedDuringRampUp, // Visits earned during ramp-up period
    earnedAfterRampUp: totalEarnedSinceProration, // Visits earned after ramp-up (what we measure)
    visitsRemaining,
    workingDaysRemaining,
    weeksRemaining,
    weeklySlots,
    slotsRemaining,
    ...pace,
  };
}
