// Maintenance mode — stored in localStorage so admins can toggle it without
// touching the (very large) GlobalSettings module. When enabled, non-admin
// users see a branded maintenance page instead of the app.
import { loadSettingsAsync } from "./calculations";

const KEY = "cacts_maintenance";
const MSG_KEY = "cacts_maintenance_message";

export interface MaintenanceState {
  enabled: boolean;
  message: string;
}

export function getMaintenance(): MaintenanceState {
  try {
    const raw = localStorage.getItem(KEY);
    const msg = localStorage.getItem(MSG_KEY) || "";
    return { enabled: raw === "true", message: msg };
  } catch {
    return { enabled: false, message: "" };
  }
}

export function setMaintenance(enabled: boolean, message: string) {
  localStorage.setItem(KEY, enabled ? "true" : "false");
  localStorage.setItem(MSG_KEY, message || "");
  // Broadcast so other tabs update immediately.
  window.dispatchEvent(
    new StorageEvent("storage", {
      key: KEY,
      newValue: enabled ? "true" : "false",
    }),
  );
}

// Async check that also reads the shared settings (so an admin who toggles
// maintenance on one machine is reflected for clinicians on another once
// settings sync). Falls back to localStorage for offline / preview.
export async function checkMaintenance(): Promise<MaintenanceState> {
  const local = getMaintenance();
  try {
    const settings = await loadSettingsAsync().catch(() => null as any);
    const spEnabled = (settings as any)?.maintenanceMode;
    const spMsg = (settings as any)?.maintenanceMessage || "";
    if (typeof spEnabled === "boolean") {
      return { enabled: spEnabled, message: spMsg || local.message };
    }
  } catch {
    // ignore — fall back to local
  }
  return local;
}

import { useEffect, useState } from "react";

// React hook: returns true when maintenance mode is ON and the current user
// is NOT an admin (admins always bypass so they can turn it off). Re-checks
// on storage events so toggling in another tab updates instantly.
export function useMaintenanceGate(isAdmin: boolean): boolean {
  const [blocked, setBlocked] = useState<boolean>(() => {
    if (isAdmin) return false;
    return getMaintenance().enabled;
  });

  useEffect(() => {
    if (isAdmin) {
      setBlocked(false);
      return;
    }
    const apply = () => setBlocked(getMaintenance().enabled);
    apply();
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === "cacts_maintenance" ||
        e.key === "cacts_maintenance_message" ||
        e.key === null
      ) {
        apply();
      }
    };
    window.addEventListener("storage", onStorage);
    // Also poll settings once on mount in case an admin enabled it remotely.
    checkMaintenance().then((s) => {
      if (!isAdmin) setBlocked(s.enabled);
    });
    return () => window.removeEventListener("storage", onStorage);
  }, [isAdmin]);

  return blocked;
}
