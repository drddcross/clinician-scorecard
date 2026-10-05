// CalendarEvents — shared calendar events storage (localStorage + SharePoint).
// Events are visible to all clinicians (read-only) and managed by admins.
import {
  fetchSharePointList,
  createSharePointItem,
  updateSharePointItem,
  deleteSharePointItem,
  ensureListExists,
  ensureDataColumn,
  buildDataFields,
  findDataColumn,
} from "./sharepoint";
import { CalendarEvent } from "./calendarEventTypes";

export type { CalendarEvent };

const STORAGE_KEY = "cacts_calendar_events";
let _cache: CalendarEvent[] | null = null;
let _cacheTime = 0;
const CACHE_TTL = 60_000; // 1 minute

export function invalidateCalendarEventsCache() {
  _cache = null;
  _cacheTime = 0;
}

function loadFromLocal(): CalendarEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as CalendarEvent[];
  } catch {}
  return [];
}

function saveLocal(events: CalendarEvent[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
  _cache = events;
  _cacheTime = Date.now();
}

export async function loadCalendarEventsAsync(
  forceRefresh = false,
): Promise<CalendarEvent[]> {
  if (!forceRefresh && _cache && Date.now() - _cacheTime < CACHE_TTL) {
    return _cache;
  }

  // Try SharePoint first
  try {
    await ensureListExists("CalendarEvents");
    await ensureDataColumn("CalendarEvents");
    const items = await fetchSharePointList("CalendarEvents");
    const dataCol = await findDataColumn("CalendarEvents");
    if (dataCol && items.length > 0) {
      const events: CalendarEvent[] = [];
      for (const item of items) {
        const raw = item[dataCol];
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.id) events.push(parsed);
          } catch {}
        }
      }
      // Merge with any local-only events not yet synced
      const local = loadFromLocal();
      const spIds = new Set(events.map((e) => e.id));
      const unsynced = local.filter(
        (e) => !spIds.has(e.id) && !e.id.startsWith("sp_"),
      );
      const merged = [...events, ...unsynced];
      saveLocal(merged);
      return merged;
    }
  } catch (e: any) {
    console.warn(
      "[calendarEvents] SP load failed, using local:",
      e?.message || e,
    );
  }

  // Fallback to localStorage
  const local = loadFromLocal();
  _cache = local;
  _cacheTime = Date.now();
  return local;
}

export async function saveCalendarEventAsync(
  event: CalendarEvent,
): Promise<CalendarEvent> {
  const events = await loadCalendarEventsAsync(true);
  const existing = events.find((e) => e.id === event.id);
  let updated: CalendarEvent[];
  if (existing) {
    updated = events.map((e) => (e.id === event.id ? event : e));
  } else {
    updated = [...events, event];
  }
  saveLocal(updated);

  // Sync to SharePoint (best-effort)
  try {
    await ensureListExists("CalendarEvents");
    await ensureDataColumn("CalendarEvents");
    const dataStr = JSON.stringify(event);
    const fields = await buildDataFields("CalendarEvents", "Event", dataStr);
    if (fields) {
      // Try to find existing SP item by matching the event id in its data
      const items = await fetchSharePointList("CalendarEvents");
      const dataCol = await findDataColumn("CalendarEvents");
      let spId: string | null = null;
      if (dataCol) {
        for (const item of items) {
          if (item[dataCol]) {
            try {
              const parsed = JSON.parse(item[dataCol]);
              if (parsed.id === event.id) {
                spId = item.id;
                break;
              }
            } catch {}
          }
        }
      }
      if (spId) {
        await updateSharePointItem("CalendarEvents", spId, fields);
      } else {
        const created = await createSharePointItem("CalendarEvents", fields);
        // Update local id prefix to mark as synced
        if (created?.id) {
          const synced = { ...event };
          const reUpdated = updated.map((e) =>
            e.id === event.id ? synced : e,
          );
          saveLocal(reUpdated);
        }
      }
    }
  } catch (e: any) {
    console.warn(
      "[calendarEvents] SP save failed (saved locally):",
      e?.message || e,
    );
  }

  invalidateCalendarEventsCache();
  return event;
}

export async function deleteCalendarEventAsync(id: string): Promise<void> {
  const events = await loadCalendarEventsAsync(true);
  const updated = events.filter((e) => e.id !== id);
  saveLocal(updated);

  try {
    const items = await fetchSharePointList("CalendarEvents");
    const dataCol = await findDataColumn("CalendarEvents");
    if (dataCol) {
      for (const item of items) {
        if (item[dataCol]) {
          try {
            const parsed = JSON.parse(item[dataCol]);
            if (parsed.id === id) {
              await deleteSharePointItem("CalendarEvents", item.id);
              break;
            }
          } catch {}
        }
      }
    }
  } catch (e: any) {
    console.warn("[calendarEvents] SP delete failed:", e?.message || e);
  }

  invalidateCalendarEventsCache();
}

export function makeEventId(): string {
  return (
    "evt_" + Math.random().toString(36).substr(2, 9) + Date.now().toString(36)
  );
}
