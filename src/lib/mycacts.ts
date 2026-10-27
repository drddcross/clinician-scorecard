// MyCACTS portal data model — the central intranet layer that wraps the
// clinician scorecard (and future apps) under one portal shell.
//
// A MyCACTS user has:
//   - a MyCACTS role (Super Admin | Staff | Clinician)
//   - a set of apps they can access
//   - a per-app role/access level
//
// Super Admins can edit the site through "Settings" (user management). They
// see the same dashboard as everyone else, plus extra MyCACTS links below the
// app links in the portal sidebar.

// ── Roles ────────────────────────────────────────────────────────────────
// MyCACTS-level role. Super Admin can manage users + edit the site. Staff and
// Clinician are standard portal users whose access is gated per-app.
export type MyCactsRole = "Super Admin" | "Staff" | "Clinician";

// Per-app access level. "Admin" = full app admin tools, "User" = standard app
// experience, "None" = no access (app hidden from their dashboard).
export type AppAccessLevel = "Admin" | "User" | "None";

// ── Apps ─────────────────────────────────────────────────────────────────
// A registered app inside MyCACTS. Each app owns its own side menu and routes.
export interface MyCactsApp {
  id: string; // stable slug, e.g. "scorecard"
  name: string; // display name, e.g. "Hours of Care Scorecard"
  description: string;
  icon: string; // lucide icon name
  entryPath: string; // route to enter the app, e.g. "/app/scorecard"
}

export const MYCACTS_APPS: MyCactsApp[] = [
  {
    id: "scorecard",
    name: "Hours of Care Scorecard",
    description: "Clinician visit pace, PTO balance, and time-off requests.",
    icon: "Award",
    entryPath: "/app/scorecard",
  },
];

export function getAppById(id: string): MyCactsApp | undefined {
  return MYCACTS_APPS.find((a) => a.id === id);
}

// ── Users ────────────────────────────────────────────────────────────────
// A MyCACTS user record. `appAccess` maps app id → access level. Apps not
// listed default to "None".
export interface MyCactsUser {
  id: string;
  name: string;
  email: string;
  mycactsRole: MyCactsRole;
  appAccess: Record<string, AppAccessLevel>;
  createdAt: string; // ISO
}

// ── Announcements ────────────────────────────────────────────────────────
// Portal-wide announcements shown on the shared dashboard.
export interface Announcement {
  id: string;
  title: string;
  body: string;
  date: string; // ISO
  pinned?: boolean;
}

// ── Portal settings (the whole MyCACTS config blob) ──────────────────────
export interface MyCactsSettings {
  users: MyCactsUser[];
  announcements: Announcement[];
}

export const EMPTY_MYCACTS_SETTINGS: MyCactsSettings = {
  users: [],
  announcements: [],
};

// ── Persistence ──────────────────────────────────────────────────────────
// Stored in localStorage `mycacts_settings` and synced best-effort to a
// SharePoint "MyCACTSSettings" list so other Super Admins see the same
// config. localStorage remains the source of truth if SP is unavailable.
const LS_KEY = "mycacts_settings";

let _cache: MyCactsSettings | null = null;
let _cacheTime = 0;

export async function loadMyCactsSettingsAsync(
  forceRefresh = false,
): Promise<MyCactsSettings> {
  if (
    _cache &&
    (!forceRefresh || Date.now() - _cacheTime < 4000) &&
    Date.now() - _cacheTime < 300000
  ) {
    return _cache;
  }

  let spSettings: MyCactsSettings | null = null;
  try {
    const { fetchSharePointList, findDataColumn } =
      await import("./sharepoint");
    const items = await fetchSharePointList("MyCACTSSettings");
    if (items && items.length > 0) {
      const dataCol = await findDataColumn("MyCACTSSettings");
      const item = items[0];
      const jsonStr = dataCol ? item[dataCol] || item.Data : item.Data;
      if (jsonStr) {
        const parsed = JSON.parse(jsonStr);
        if (parsed && typeof parsed === "object")
          spSettings = parsed as MyCactsSettings;
      }
    }
  } catch (e) {
    console.warn("[mycacts] SP load failed, using localStorage", e);
  }

  let localSettings: MyCactsSettings = { ...EMPTY_MYCACTS_SETTINGS };
  const saved = localStorage.getItem(LS_KEY);
  if (saved) {
    try {
      localSettings = { ...EMPTY_MYCACTS_SETTINGS, ...JSON.parse(saved) };
    } catch {}
  }

  // Prefer SP; fall back to local.
  const merged: MyCactsSettings = spSettings
    ? {
        users: spSettings.users ?? [],
        announcements: spSettings.announcements ?? [],
      }
    : localSettings;

  try {
    localStorage.setItem(LS_KEY, JSON.stringify(merged));
  } catch {}
  _cache = merged;
  _cacheTime = Date.now();
  return merged;
}

export async function saveMyCactsSettingsAsync(
  settings: MyCactsSettings,
): Promise<void> {
  _cache = settings;
  _cacheTime = Date.now();
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(settings));
  } catch {}
  try {
    const {
      fetchSharePointList,
      updateSharePointItem,
      createSharePointItem,
      ensureDataColumn,
      buildDataFields,
    } = await import("./sharepoint");
    await ensureDataColumn("MyCACTSSettings");
    const items = await fetchSharePointList("MyCACTSSettings");
    const dataStr = JSON.stringify(settings);
    const fields = await buildDataFields(
      "MyCACTSSettings",
      "MyCACTSSettings",
      dataStr,
    );
    if (!fields) return;
    if (items.length > 0) {
      await updateSharePointItem("MyCACTSSettings", items[0].id, fields);
    } else {
      await createSharePointItem("MyCACTSSettings", fields);
    }
  } catch (e: any) {
    console.error("[mycacts] SP save failed:", e?.message || e);
  }
}

export function invalidateMyCactsCache() {
  _cache = null;
}

// ── Helpers ─────────────────────────────────────────────────────────────
// Resolve the current user's portal settings from their email. Returns the
// matched MyCactsUser (or null) and a flag for Super Admin.
export function resolveMyCactsUser(
  email: string | null,
  settings: MyCactsSettings,
): MyCactsUser | null {
  if (!email) return null;
  const norm = email.toLowerCase().trim();
  return (
    settings.users.find((u) => u.email.toLowerCase().trim() === norm) || null
  );
}

export function isSuperAdmin(
  email: string | null,
  settings: MyCactsSettings,
): boolean {
  const user = resolveMyCactsUser(email, settings);
  return user?.mycactsRole === "Super Admin";
}

// Which apps does this user have access to (access level !== "None")?
export function accessibleApps(
  email: string | null,
  settings: MyCactsSettings,
): MyCactsApp[] {
  const user = resolveMyCactsUser(email, settings);
  if (!user) return [];
  return MYCACTS_APPS.filter(
    (app) => (user.appAccess[app.id] || "None") !== "None",
  );
}

// Per-app access level for a user. Super Admins implicitly get "Admin" on every
// app so they can manage it through Settings.
export function appAccessFor(
  email: string | null,
  appId: string,
  settings: MyCactsSettings,
): AppAccessLevel {
  if (isSuperAdmin(email, settings)) return "Admin";
  const user = resolveMyCactsUser(email, settings);
  if (!user) return "None";
  return user.appAccess[appId] || "None";
}

// Generate a stable id for new records.
export function genId(prefix = "id"): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}
