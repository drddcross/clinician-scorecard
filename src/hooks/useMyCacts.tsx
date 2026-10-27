// useMyCacts — portal context + hook for MyCACTS settings (users, apps,
// announcements). Wraps the app so any component can read the current user's
// portal role, accessible apps, and per-app access level.
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  ReactNode,
} from "react";
import { useUser } from "@/lib/userContext";
import {
  MyCactsSettings,
  EMPTY_MYCACTS_SETTINGS,
  loadMyCactsSettingsAsync,
  saveMyCactsSettingsAsync,
  resolveMyCactsUser,
  isSuperAdmin,
  accessibleApps,
  appAccessFor,
  MyCactsUser,
  MyCactsApp,
  AppAccessLevel,
  genId,
} from "@/lib/mycacts";

interface MyCactsContextValue {
  settings: MyCactsSettings;
  isLoading: boolean;
  currentUser: MyCactsUser | null;
  isSuperAdmin: boolean;
  accessibleApps: MyCactsApp[];
  appAccess: (appId: string) => AppAccessLevel;
  saveSettings: (next: MyCactsSettings) => Promise<void>;
  refresh: () => Promise<void>;
}

const MyCactsContext = createContext<MyCactsContextValue | undefined>(
  undefined,
);

export function MyCactsProvider({ children }: { children: ReactNode }) {
  const { userEmail } = useUser();
  const [settings, setSettings] = useState<MyCactsSettings>(
    EMPTY_MYCACTS_SETTINGS,
  );
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(async () => {
    const loaded = await loadMyCactsSettingsAsync();
    setSettings(loaded);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const saveSettings = useCallback(async (next: MyCactsSettings) => {
    setSettings(next);
    await saveMyCactsSettingsAsync(next);
  }, []);

  const value: MyCactsContextValue = {
    settings,
    isLoading,
    currentUser: resolveMyCactsUser(userEmail, settings),
    isSuperAdmin: isSuperAdmin(userEmail, settings),
    accessibleApps: accessibleApps(userEmail, settings),
    appAccess: (appId: string) => appAccessFor(userEmail, appId, settings),
    saveSettings,
    refresh,
  };

  return (
    <MyCactsContext.Provider value={value}>{children}</MyCactsContext.Provider>
  );
}

export function useMyCacts() {
  const ctx = useContext(MyCactsContext);
  if (ctx === undefined) {
    // Safe default during HMR / before provider mounts.
    return {
      settings: EMPTY_MYCACTS_SETTINGS,
      isLoading: true,
      currentUser: null,
      isSuperAdmin: false,
      accessibleApps: [] as MyCactsApp[],
      appAccess: (() => "None") as (appId: string) => AppAccessLevel,
      saveSettings: (async () => {}) as (
        next: MyCactsSettings,
      ) => Promise<void>,
      refresh: (async () => {}) as () => Promise<void>,
    };
  }
  return ctx;
}

// Re-export helpers for convenience.
export { genId };
export type { MyCactsUser, MyCactsApp, AppAccessLevel };
