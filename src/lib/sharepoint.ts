// Cache-bust: v9 — deduplicate site/lists fetches, $select fields, reduce $top
import { msalInstance, loginRequest } from "./msalConfig";

const GRAPH_ENDPOINT = "https://graph.microsoft.com/v1.0";
const SITE_HOSTNAME = "netorgft6435384.sharepoint.com";
const SITE_PATH = "/sites/CACTSADMIN";

let siteIdCache: string | null = null;
let siteIdPromise: Promise<string> | null = null;
let listIdsCache: Record<string, string> = {};
let allListsCache: any[] | null = null;
let allListsPromise: Promise<any[]> | null = null;

async function acquireTokenSilentWithTimeout(
  timeoutMs: number,
): Promise<string> {
  const account = msalInstance.getActiveAccount();
  if (!account) {
    throw new Error("No active account! Verify a user has been signed in.");
  }

  const tokenPromise = msalInstance.acquireTokenSilent({
    ...loginRequest,
    account,
  });

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(
      () =>
        reject(
          new Error(`Token acquisition timed out after ${timeoutMs / 1000}s`),
        ),
      timeoutMs,
    ),
  );

  const response = await Promise.race([tokenPromise, timeoutPromise]);
  return response.accessToken;
}

// If silent acquisition is stuck (common right after a fresh sign-in when
// MSAL's hidden iframe renewal hangs), fall back to an interactive redirect.
// This guarantees the user can always sync, instead of seeing "0 re-synced,
// N failed" forever.
let interactiveFallbackInProgress = false;

export async function getAccessToken(): Promise<string> {
  // First attempt: silent, 30s timeout.
  try {
    return await acquireTokenSilentWithTimeout(30000);
  } catch (e: any) {
    const msg = e?.message || String(e);

    // A genuine auth error (not a timeout) — surface it.
    if (!msg.includes("timed out")) {
      throw e;
    }
  }

  // Timed out once. Retry silent (the cache may have warmed in the meantime).
  console.warn("[getAccessToken] First attempt timed out, retrying silent...");
  try {
    return await acquireTokenSilentWithTimeout(30000);
  } catch (e: any) {
    const msg = e?.message || String(e);
    if (!msg.includes("timed out")) {
      throw e;
    }
  }

  // Still stuck — fall back to an interactive redirect so the user is never
  // permanently blocked. acquireTokenRedirect navigates away and back, so
  // nothing after this line runs on success.
  if (!interactiveFallbackInProgress) {
    interactiveFallbackInProgress = true;
    const account = msalInstance.getActiveAccount();
    console.warn(
      "[getAccessToken] Silent token acquisition stuck — falling back to interactive redirect.",
    );
    try {
      await msalInstance.acquireTokenRedirect({
        ...loginRequest,
        account: account || undefined,
      });
    } finally {
      interactiveFallbackInProgress = false;
    }
  }

  // If we reach here, the redirect didn't fire (rare) — throw so the caller
  // surfaces an honest error instead of hanging.
  throw new Error(
    "Token acquisition failed: silent timed out and interactive redirect did not start. Please sign out and back in.",
  );
}

// Timeout wrapper for fetch — prevents Graph API calls from hanging forever
function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = 20000,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() =>
    clearTimeout(timeout),
  );
}

export async function fetchWithGraph(
  endpoint: string,
  options: RequestInit = {},
) {
  const token = await getAccessToken();
  const headers = new Headers(options.headers || {});
  headers.append("Authorization", `Bearer ${token}`);
  headers.append("Content-Type", "application/json");

  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${GRAPH_ENDPOINT}${endpoint}`,
      { ...options, headers },
      20000,
    );
  } catch (err: any) {
    if (err.name === "AbortError") {
      console.error(`[Graph API TIMEOUT] ${endpoint} — request took >20s`);
      throw new Error(`Graph API timeout: ${endpoint}`);
    }
    throw err;
  }

  if (!response.ok) {
    let errorBody = null;
    try {
      errorBody = await response.json();
    } catch {}
    const errorMsg =
      errorBody?.error?.message || errorBody?.message || response.statusText;
    console.error(
      `[Graph API ${response.status}] ${endpoint}`,
      errorMsg,
      errorBody,
    );
    throw new Error(`Graph API error: ${errorMsg}`);
  }

  if (response.status === 204) return null;
  return response.json();
}

// Shared promise for site ID — all parallel callers share ONE fetch
export async function getSiteId(): Promise<string> {
  if (siteIdCache) return siteIdCache;
  if (siteIdPromise) return siteIdPromise;
  siteIdPromise = (async () => {
    const site = await fetchWithGraph(`/sites/${SITE_HOSTNAME}:${SITE_PATH}`);
    siteIdCache = site.id;
    return site.id;
  })();
  return siteIdPromise;
}

// Shared promise for the full lists collection — all parallel callers share ONE fetch
async function getAllLists(): Promise<any[]> {
  if (allListsCache) return allListsCache;
  if (allListsPromise) return allListsPromise;
  allListsPromise = (async () => {
    const siteId = await getSiteId();
    const listsResponse = await fetchWithGraph(
      `/sites/${siteId}/lists?$select=id,name,displayName`,
    );
    allListsCache = listsResponse.value;
    return allListsCache;
  })();
  return allListsPromise;
}

// Lists this app owns and manages. If any is missing in SharePoint we
// auto-create it (with a "Data" JSON column) so admins never hand-create lists
// and uploads / time-off requests always sync for every user.
const KNOWN_LISTS = [
  "GlobalSettings",
  "Clinicians",
  "MonthlyLogs",
  "ImportedReports",
  "AuditLog",
  "TimeOffRequests",
];

// Dedupe concurrent list-creation attempts so two parallel callers don't
// both POST the same list (which 409s on the second one).
const ensureListPromises = new Map<string, Promise<void>>();

// Create a SharePoint list if it doesn't exist yet (with a Data column included
// in the same call). No-op if the list is already present. Safe to call often.
export async function ensureListExists(listName: string): Promise<void> {
  const existing = ensureListPromises.get(listName);
  if (existing) return existing;
  const promise = (async () => {
    const lowerName = listName.toLowerCase();
    const lists = await getAllLists();
    const exists = lists.some(
      (l: any) =>
        (l.displayName && l.displayName.toLowerCase() === lowerName) ||
        (l.name && l.name.toLowerCase() === lowerName),
    );
    if (exists) return;
    try {
      const siteId = await getSiteId();
      console.log(`[ensureListExists] Creating missing list "${listName}"`);
      await fetchWithGraph(`/sites/${siteId}/lists`, {
        method: "POST",
        body: JSON.stringify({
          displayName: listName,
          list: { template: "genericList" },
          columns: [
            {
              name: "Data",
              displayName: "Data",
              text: { allowMultipleLines: true, maxLength: 1000000 },
            },
          ],
        }),
      });
    } catch (e: any) {
      // A 409/name-collision means another caller (or a prior session) already
      // created it — that's fine, not a real failure.
      const msg = (e?.message || String(e)).toLowerCase();
      if (
        !msg.includes("already") &&
        !msg.includes("conflict") &&
        !msg.includes("409")
      ) {
        console.error(
          `[ensureListExists] Failed to create list "${listName}":`,
          e?.message || e,
        );
      }
    }
    // Bust caches so the next getListId/ensureDataColumn sees the new list.
    allListsCache = null;
    allListsPromise = null;
    delete listIdsCache[listName];
  })();
  ensureListPromises.set(listName, promise);
  try {
    await promise;
  } finally {
    ensureListPromises.delete(listName);
  }
}

export async function getListId(listName: string): Promise<string> {
  if (listIdsCache[listName]) return listIdsCache[listName];

  // Self-provisioning: if one of our own lists is missing, create it now so the
  // app keeps working without manual SharePoint setup.
  if (KNOWN_LISTS.includes(listName)) {
    await ensureListExists(listName);
  }

  const lists = await getAllLists();

  const lowerName = listName.toLowerCase();
  const list = lists.find(
    (l: any) =>
      (l.displayName && l.displayName.toLowerCase() === lowerName) ||
      (l.name && l.name.toLowerCase() === lowerName),
  );

  if (!list) {
    const available = lists
      .map((l: any) => l.displayName || l.name)
      .filter(Boolean);
    console.error(
      `[getListId] List "${listName}" not found. Available lists:`,
      available,
    );
    throw new Error(`List ${listName} not found`);
  }

  listIdsCache[listName] = list.id;
  return list.id;
}

// ── Simplified Data Column Logic ──
// The app stores all its data as JSON inside a single "Data" column on each
// SharePoint list. If the column is missing (e.g. a newly created list), we
// AUTOMATICALLY create it so saves don't silently fail and other users can't
// see uploads.
// The internal name may differ from "Data" (SharePoint sometimes mangles names),
// so we detect the internal name ONCE per list, then cache it.

const dataColumnInternalName = new Map<string, string>(); // listName -> internal column name
let columnDetectionDone = false;

// Load cached column names from localStorage so we don't re-fetch on every login
try {
  const cached = localStorage.getItem("cacts_column_cache");
  if (cached) {
    const parsed = JSON.parse(cached);
    if (parsed && typeof parsed === "object") {
      for (const [k, v] of Object.entries(parsed)) {
        dataColumnInternalName.set(k, v as string);
      }
      columnDetectionDone = true;
      console.log(
        "[detectColumns] Loaded cached column names from localStorage",
      );
    }
  }
} catch {}

let columnDetectionPromise: Promise<void> | null = null;

// Create a "Data" column (Multiple lines of text) on a list if it doesn't exist.
// Returns the internal name of the column (created or existing).
async function ensureDataColumnExists(
  siteId: string,
  listId: string,
  listName: string,
): Promise<string | null> {
  try {
    const cols = await fetchWithGraph(
      `/sites/${siteId}/lists/${listId}/columns?$select=name,displayName`,
    );

    // 1. Exact "Data" match
    const dataCol = cols.value.find((c: any) => {
      const dn = (c.displayName || "").toLowerCase();
      const nm = (c.name || "").toLowerCase();
      return dn === "data" || nm === "data";
    });
    if (dataCol) {
      return dataCol.name || dataCol.displayName || "Data";
    }

    // 2. Fuzzy match (contains "data", not "title")
    const fuzzy = cols.value.find((c: any) => {
      const name = (c.displayName || c.name || "").toLowerCase();
      return name.includes("data") && name !== "title";
    });
    if (fuzzy) {
      return fuzzy.name || fuzzy.displayName || "Data";
    }

    // 3. No Data column found — CREATE IT
    console.log(
      `[ensureDataColumnExists] Creating "Data" column on list "${listName}"`,
    );
    try {
      const created = await fetchWithGraph(
        `/sites/${siteId}/lists/${listId}/columns`,
        {
          method: "POST",
          body: JSON.stringify({
            name: "Data",
            displayName: "Data",
            text: {
              allowMultipleLines: true,
              appendChangesToExistingText: false,
              linesForEditing: 6,
              maxLength: 1000000,
            },
          }),
        },
      );
      // SharePoint may return the created column with its internal name
      if (created && (created.name || created.displayName)) {
        console.log(
          `[ensureDataColumnExists] Created column on "${listName}" as "${created.name || created.displayName}"`,
        );
        return created.name || created.displayName || "Data";
      }
    } catch (createErr: any) {
      console.error(
        `[ensureDataColumnExists] FAILED to create "Data" column on "${listName}":`,
        createErr?.message || createErr,
      );
      // Surface the failure loudly so it isn't a silent failure
      window.dispatchEvent(
        new CustomEvent("cacts-sp-column-error", {
          detail: { listName, error: createErr?.message || String(createErr) },
        }),
      );
    }
    return "Data"; // fallback name (writes may fail, but we tried)
  } catch (e: any) {
    console.error(
      `[ensureDataColumnExists] Could not inspect columns on "${listName}":`,
      e?.message || e,
    );
    return null;
  }
}

// Detect (and create if missing) the internal name of the "Data" column on each list.
// Runs once per session via a SHARED promise. Results cached in localStorage.
async function detectColumnInternalNames(): Promise<void> {
  if (columnDetectionPromise) return columnDetectionPromise;
  columnDetectionPromise = (async () => {
    const siteId = await getSiteId();

    const results = await Promise.allSettled(
      KNOWN_LISTS.map(async (listName) => {
        const listId = await getListId(listName);
        const internalName = await ensureDataColumnExists(
          siteId,
          listId,
          listName,
        );
        return [listName, internalName || "Data"] as [string, string];
      }),
    );

    for (const result of results) {
      if (result.status === "fulfilled") {
        const [listName, internalName] = result.value;
        dataColumnInternalName.set(listName, internalName);
      }
    }

    try {
      const cacheObj: Record<string, string> = {};
      dataColumnInternalName.forEach((v, k) => {
        cacheObj[k] = v;
      });
      localStorage.setItem("cacts_column_cache", JSON.stringify(cacheObj));
    } catch {}
  })();
  return columnDetectionPromise;
}

// Public: ensure column detection has run. Safe to call multiple times.
export async function ensureDataColumn(listName: string): Promise<void> {
  if (dataColumnInternalName.has(listName)) return;
  await detectColumnInternalNames();
}

export async function ensureAllDataColumns(): Promise<void> {
  if (columnDetectionDone && dataColumnInternalName.size > 0) return;
  await detectColumnInternalNames();
}

// Build fields object for a SharePoint item using the detected column name.
export async function buildDataFields(
  listName: string,
  title: string,
  jsonData: string,
): Promise<any> {
  await ensureDataColumn(listName);
  const colName = dataColumnInternalName.get(listName) || "Data";
  return { Title: title, [colName]: jsonData };
}

// Extract JSON data from a SharePoint item.
export async function extractDataField(
  listName: string,
  item: any,
): Promise<string | null> {
  await ensureDataColumn(listName);
  const colName = dataColumnInternalName.get(listName);

  // Try the detected internal name first
  if (colName && item[colName]) return item[colName];

  // Try common variations
  const candidates = [
    "Data",
    "data",
    "SettingsData",
    "ClinicianData",
    "LogData",
    "ImportData",
    "ClinicianIds",
    "Content",
    "RosterJson",
  ];
  for (const c of candidates) {
    if (
      item[c] &&
      typeof item[c] === "string" &&
      item[c].trim().startsWith("{")
    ) {
      return item[c];
    }
  }

  // Try Title as JSON
  if (
    item.Title &&
    typeof item.Title === "string" &&
    item.Title.trim().startsWith("{")
  ) {
    return item.Title;
  }

  return null;
}

// Also expose findDataColumn for backward compat (calculations.ts imports it)
export async function findDataColumn(listName: string): Promise<string | null> {
  await ensureDataColumn(listName);
  return dataColumnInternalName.get(listName) || null;
}

// ── CRUD Operations ──

export async function addAuditLog(action: string, details: string) {
  try {
    const siteId = await getSiteId();
    const listId = await getListId("AuditLog");
    await ensureDataColumn("AuditLog");
    const account = msalInstance.getActiveAccount();
    const user = account?.username || "Unknown";
    const data = JSON.stringify({
      action,
      details,
      user,
      timestamp: new Date().toISOString(),
    });
    const fields = await buildDataFields("AuditLog", action, data);
    if (!fields) return;

    await fetchWithGraph(`/sites/${siteId}/lists/${listId}/items`, {
      method: "POST",
      body: JSON.stringify({ fields }),
    });
  } catch (error) {
    console.error("Failed to write audit log", error);
  }
}

export async function getAuthorizedStaff(): Promise<any[]> {
  try {
    const siteId = await getSiteId();
    const listId = await getListId("WeeklyWrapUps");
    const data = await fetchWithGraph(
      `/sites/${siteId}/lists/${listId}/items?expand=fields&$top=5&$filter=fields/ClinicianName eq 'SYSTEM_ROSTER'&$select=id,ClinicianName,SubmissionData`,
    );
    if (data.value && data.value.length > 0) {
      const rosterField = data.value[0].fields;
      const raw =
        rosterField.SubmissionData || rosterField.Data || rosterField.Content;
      if (raw && typeof raw === "string") {
        try {
          return JSON.parse(raw);
        } catch {}
      }
    }
  } catch (error) {
    console.warn("Could not fetch SYSTEM_ROSTER from WeeklyWrapUps", error);
  }
  return [];
}

// Deduplicate concurrent list fetches — if 3 callers request "Clinicians"
// at the same time, only ONE Graph API call is made.
const listFetchPromises = new Map<string, Promise<any[]>>();

export async function fetchSharePointList(listName: string) {
  // If a fetch for this list is already in flight, reuse it
  const existing = listFetchPromises.get(listName);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const siteId = await getSiteId();
      const listId = await getListId(listName);
      // Use $select to only fetch the fields we need (id + Data column).
      // This dramatically reduces payload size vs fetching ALL fields.
      const dataCol = dataColumnInternalName.get(listName) || "Data";
      const data = await fetchWithGraph(
        `/sites/${siteId}/lists/${listId}/items?expand=fields($select=id,Title,${dataCol})&$top=500`,
      );
      return data.value.map((item: any) => ({
        id: item.id,
        ...item.fields,
      }));
    } catch (error) {
      console.error(`Failed to fetch list ${listName}`, error);
      return [];
    } finally {
      listFetchPromises.delete(listName);
    }
  })();

  listFetchPromises.set(listName, promise);
  return promise;
}

export async function createSharePointItem(listName: string, fields: any) {
  const siteId = await getSiteId();
  const listId = await getListId(listName);
  return fetchWithGraph(`/sites/${siteId}/lists/${listId}/items`, {
    method: "POST",
    body: JSON.stringify({ fields }),
  });
}

export async function updateSharePointItem(
  listName: string,
  itemId: string,
  fields: any,
) {
  const siteId = await getSiteId();
  const listId = await getListId(listName);
  return fetchWithGraph(`/sites/${siteId}/lists/${listId}/items/${itemId}`, {
    method: "PATCH",
    body: JSON.stringify({ fields }),
  });
}

export async function deleteSharePointItem(listName: string, itemId: string) {
  const siteId = await getSiteId();
  const listId = await getListId(listName);
  return fetchWithGraph(`/sites/${siteId}/lists/${listId}/items/${itemId}`, {
    method: "DELETE",
  });
}

// ── WeeklyWrapUps: fetch clinician submissions from the other app ──

export interface ShortVisitEntry {
  clientIdentifier: string;
  date: string; // YYYY-MM-DD
  duration: string; // "30 minutes" or "45 minutes"
}

export interface WeeklyWrapUpSubmission {
  clinicianName: string;
  weekEnding: string; // YYYY-MM-DD
  shortVisitsCount: number;
  totalVisits: number;
  status: string;
  shortVisits: ShortVisitEntry[]; // individual short visit details
}

export async function fetchWeeklyWrapUps(): Promise<WeeklyWrapUpSubmission[]> {
  try {
    const siteId = await getSiteId();
    const listId = await getListId("WeeklyWrapUps");
    // Only fetch the fields we need, limit to recent submissions
    const data = await fetchWithGraph(
      `/sites/${siteId}/lists/${listId}/items?expand=fields&$top=500&$select=id,ClinicianName,SubmissionData,WeekEnding,Status`,
    );

    const submissions: WeeklyWrapUpSubmission[] = [];
    for (const item of data.value) {
      const fields = item.fields || {};
      const clinicianName = fields.ClinicianName || "";
      if (
        !clinicianName ||
        clinicianName === "SYSTEM_ROSTER" ||
        clinicianName === "APP_AUDIT_LOGS"
      )
        continue;

      let submissionData: any = null;
      const raw = fields.SubmissionData;
      if (raw && typeof raw === "string") {
        try {
          submissionData = JSON.parse(raw);
        } catch {}
      }

      if (submissionData) {
        const shortVisits: ShortVisitEntry[] = Array.isArray(
          submissionData.shortVisits,
        )
          ? submissionData.shortVisits.map((sv: any) => ({
              clientIdentifier: sv.clientIdentifier || "",
              date: sv.date || "",
              duration: sv.duration || "30 minutes",
            }))
          : [];
        submissions.push({
          clinicianName,
          weekEnding:
            submissionData.weekEnding || fields.WeekEnding?.split("T")[0] || "",
          shortVisitsCount: shortVisits.length,
          totalVisits: Number(submissionData.totalVisits) || 0,
          status: submissionData.status || fields.Status || "",
          shortVisits,
        });
      }
    }
    return submissions;
  } catch (error) {
    console.error("Failed to fetch WeeklyWrapUps", error);
    return [];
  }
}
