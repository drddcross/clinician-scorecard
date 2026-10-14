// ptoRelief — admin-granted PTO relief hours stored per clinician.
// Kept in its own module (separate from the oversized calculations.ts) so
// admins can relieve some of a clinician's negative PTO balance without
// touching the core profile model. Relief hours are ADDED to the available
// balance in the blended PTO calculation.
//
// Persistence: localStorage `cacts_pto_relief` (source of truth) + best-effort
// sync to a SharePoint "PtoRelief" list so all admins see the same values.

export interface PtoReliefEntry {
  clinicianId: string;
  clinicianName: string;
  hours: number; // relief hours granted (can be negative to reduce balance)
  note?: string;
  grantedBy?: string;
  grantedDate?: string;
}

export type PtoReliefMap = Record<string, PtoReliefEntry>;

const LS_KEY = "cacts_pto_relief";

let _cache: PtoReliefMap | null = null;
let _cacheTime = 0;

export async function loadPtoReliefAsync(
  forceRefresh = false,
): Promise<PtoReliefMap> {
  if (
    _cache &&
    (!forceRefresh || Date.now() - _cacheTime < 4000) &&
    Date.now() - _cacheTime < 300000
  ) {
    return _cache;
  }

  let spMap: PtoReliefMap = {};
  try {
    const { fetchSharePointList, findDataColumn } =
      await import("./sharepoint");
    const items = await fetchSharePointList("PtoRelief");
    if (items && items.length > 0) {
      const dataCol = await findDataColumn("PtoRelief");
      const item = items[0];
      const jsonStr = dataCol ? item[dataCol] || item.Data : item.Data;
      if (jsonStr) {
        const parsed = JSON.parse(jsonStr);
        if (parsed && typeof parsed === "object") spMap = parsed;
      }
    }
  } catch (e) {
    // List may not exist yet — fall back to localStorage.
  }

  let localMap: PtoReliefMap = {};
  const saved = localStorage.getItem(LS_KEY);
  if (saved) {
    try {
      localMap = JSON.parse(saved);
    } catch {}
  }

  // Prefer SP; fill in local-only entries
  const merged: PtoReliefMap = { ...spMap };
  for (const [id, v] of Object.entries(localMap)) {
    if (!merged[id]) merged[id] = v;
  }
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(merged));
  } catch {}
  _cache = merged;
  _cacheTime = Date.now();
  return merged;
}

export async function savePtoReliefAsync(map: PtoReliefMap): Promise<void> {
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
    await ensureDataColumn("PtoRelief");
    const items = await fetchSharePointList("PtoRelief");
    const dataStr = JSON.stringify(map);
    const fields = await buildDataFields("PtoRelief", "PtoRelief", dataStr);
    if (!fields) return;
    if (items.length > 0) {
      await updateSharePointItem("PtoRelief", items[0].id, fields);
    } else {
      await createSharePointItem("PtoRelief", fields);
    }
  } catch (e: any) {
    console.error("[ptoRelief] SP save failed:", e?.message || e);
  }
}

export async function setPtoReliefAsync(
  clinicianId: string,
  clinicianName: string,
  hours: number,
  note: string,
  grantedBy?: string,
): Promise<PtoReliefMap> {
  const map = await loadPtoReliefAsync(true);
  if (hours === 0) {
    delete map[clinicianId];
  } else {
    map[clinicianId] = {
      clinicianId,
      clinicianName,
      hours: Math.round(hours * 10) / 10,
      note: note || undefined,
      grantedBy,
      grantedDate: new Date().toISOString(),
    };
  }
  await savePtoReliefAsync(map);
  return map;
}

export function invalidatePtoReliefCache() {
  _cache = null;
}

// Synchronous helper to read relief hours for a clinician from the cached map.
export function getReliefHours(
  map: PtoReliefMap | null | undefined,
  clinicianId: string,
): number {
  if (!map || !clinicianId) return 0;
  return map[clinicianId]?.hours || 0;
}
