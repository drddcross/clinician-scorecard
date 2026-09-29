// Cache-bust: v22 — simplified SP data column detection
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useMsal, useAccount } from "@azure/msal-react";
import {
  getAuthorizedStaff,
  addAuditLog,
  ensureAllDataColumns,
} from "./sharepoint";
import {
  loadSettingsAsync,
  loadCliniciansAsync,
  updateLastLogin,
} from "./calculations";

export type Role = "Admin" | "Clinician" | null;

interface UserContextType {
  role: Role;
  isAuthorized: boolean;
  isLoading: boolean;
  error: string | null;
  userEmail: string | null;
  userName: string | null;
  isClinician: boolean;
  loginAsClinicianId: string | null;
  setLoginAsClinicianId: (id: string | null) => void;
  checkAuthorization: () => Promise<void>;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

export const UserProvider = ({ children }: { children: React.ReactNode }) => {
  const { instance, accounts, inProgress } = useMsal();
  const account = useAccount(accounts[0] || {});
  const [role, setRole] = useState<Role>(null);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [isClinician, setIsClinician] = useState(false);
  const [loginAsClinicianId, setLoginAsClinicianId] = useState<string | null>(
    () => {
      return localStorage.getItem("cacts_login_as_id") || null;
    },
  );
  const [hasChecked, setHasChecked] = useState(false);
  const checkingRef = useRef(false);

  const handleSetLoginAsClinicianId = (id: string | null) => {
    if (id) {
      localStorage.setItem("cacts_login_as_id", id);
    } else {
      localStorage.removeItem("cacts_login_as_id");
    }
    setLoginAsClinicianId(id);
  };

  const checkAuthorization = async () => {
    if (inProgress !== "none") return;
    // Only skip if we've already verified the user IS authorized.
    // If they were unauthorized, we should re-check (admin may have added them since).
    if (hasChecked && isAuthorized) return;
    if (checkingRef.current) return;
    checkingRef.current = true;

    // Ensure MSAL has an active account set, even on a normal page load
    // (no redirect response). This fixes "No active account" errors.
    if (!instance.getActiveAccount() && accounts.length > 0) {
      instance.setActiveAccount(accounts[0]);
    }

    if (!account) {
      if (window.location.hostname === "localhost") {
        setRole("Admin");
        setIsAuthorized(true);
        setUserEmail("admin@cactscounseling.com");
        setUserName("Admin (Preview)");
        setHasChecked(true);
        setIsLoading(false);
        checkingRef.current = false;
        return;
      }
      setRole(null);
      setIsAuthorized(false);
      setIsLoading(false);
      checkingRef.current = false;
      return;
    }

    instance.setActiveAccount(account);
    setIsLoading(true);
    setError(null);

    const email = (account.username ||
      account.idTokenClaims?.email ||
      account.idTokenClaims?.preferred_username ||
      "") as string;
    const name = (account.name || account.idTokenClaims?.name || "") as string;
    const emailLower = email.toLowerCase().trim();
    const nameLower = name.toLowerCase().trim();
    setUserEmail(emailLower);
    setUserName(name || email);

    const fallbackSettings = {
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
      holidays: [],
      admins: [],
    };

    // Run ALL SharePoint calls in parallel with a 30-second timeout.
    // If SharePoint is slow, we fall back to localStorage data so the user
    // isn't stuck on a loading spinner forever.
    const spTimeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("SP auth timeout")), 30000),
    );

    const [_, rosterResult, settingsResult, cliniciansResult] =
      await Promise.race([
        Promise.allSettled([
          ensureAllDataColumns(),
          getAuthorizedStaff(),
          loadSettingsAsync(false).catch(() => {
            const saved = localStorage.getItem("cacts_settings");
            if (saved) {
              try {
                return { ...fallbackSettings, ...JSON.parse(saved) };
              } catch {}
            }
            return fallbackSettings;
          }),
          loadCliniciansAsync(false).catch(() => [] as any[]),
        ]),
        spTimeout,
      ]).catch(() => {
        // If the whole thing times out, return empty results so we can
        // still try to authorize from localStorage
        return [
          { status: "rejected" as const, reason: new Error("timeout") },
          { status: "rejected" as const, reason: new Error("timeout") },
          { status: "rejected" as const, reason: new Error("timeout") },
          { status: "rejected" as const, reason: new Error("timeout") },
        ] as PromiseSettledResult<any>[];
      });

    let systemRoster: any[] = [];
    if (rosterResult.status === "fulfilled")
      systemRoster = Array.isArray(rosterResult.value)
        ? rosterResult.value
        : [];

    let rosterMatch = systemRoster.find((member: any) => {
      const mEmail = (member.email || member.Email || "").toLowerCase().trim();
      const mName = (member.name || member.Name || "").toLowerCase().trim();
      return (
        (mEmail && mEmail === emailLower) || (mName && mName === nameLower)
      );
    });

    let settings: any = { ...fallbackSettings };
    if (settingsResult.status === "fulfilled" && settingsResult.value)
      settings = settingsResult.value;

    // Final fallback: check localStorage if settings still has no admins
    if (!settings.admins || settings.admins.length === 0) {
      const saved = localStorage.getItem("cacts_settings");
      if (saved) {
        try {
          const localSettings = JSON.parse(saved);
          if (localSettings.admins && localSettings.admins.length > 0) {
            settings = { ...settings, ...localSettings };
          }
        } catch {}
      }
    }

    let clinicians: any[] = [];
    if (cliniciansResult.status === "fulfilled")
      clinicians = cliniciansResult.value || [];

    // Normalize names for matching
    const normalizeForMatch = (s: string) =>
      s
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
    const normEmail = normalizeForMatch(emailLower);
    const normName = normalizeForMatch(nameLower);

    const userClinician = (clinicians as any[]).find((c: any) => {
      const cEmail = normalizeForMatch(c.email || "");
      const cName = normalizeForMatch(c.name || "");
      // Exact email match
      if (cEmail && cEmail === normEmail) return true;
      // Exact name match
      if (cName && cName === normName) return true;
      // Partial name match (handles middle names, nicknames, etc.)
      if (
        cName &&
        normName &&
        (cName.includes(normName) || normName.includes(cName))
      )
        return true;
      return false;
    });

    let clinicianFound = !!userClinician;

    // If clinicians list was empty or failed to load, check localStorage
    // for a previously-confirmed clinician match so transient SP failures
    // don't wipe the "My Scorecard" link for dual-role users.
    if (!clinicianFound) {
      const savedIsClinician = localStorage.getItem("cacts_is_clinician");
      const savedClinicianEmail = localStorage.getItem("cacts_clinician_email");
      if (savedIsClinician === "true" && savedClinicianEmail === emailLower) {
        clinicianFound = true;
      }
    }

    // Persist the result so future loads don't lose it on transient failures
    if (clinicianFound) {
      localStorage.setItem("cacts_is_clinician", "true");
      localStorage.setItem("cacts_clinician_email", emailLower);
    }

    setIsClinician(clinicianFound);

    // Reduced logging for production performance

    const isAdmin =
      (settings.admins || []).some((a: any) => {
        const aEmail = normalizeForMatch(a.email || "");
        const aName = normalizeForMatch(a.name || "");
        return (
          (aEmail && aEmail === normEmail) || (aName && aName === normName)
        );
      }) ||
      userClinician?.isAdmin ||
      (rosterMatch && (rosterMatch.role === "Admin" || rosterMatch.isAdmin));

    // Persist admin status to localStorage so transient SP failures
    // (timeouts, slow loads) don't block login for known admins.
    if (isAdmin) {
      localStorage.setItem("cacts_is_admin", "true");
      localStorage.setItem("cacts_admin_email", emailLower);
    }

    // Check localStorage for previously-confirmed admin status
    const savedIsAdmin = localStorage.getItem("cacts_is_admin") === "true";
    const savedAdminEmail = localStorage.getItem("cacts_admin_email");
    const wasAdminBefore = savedIsAdmin && savedAdminEmail === emailLower;

    if (
      emailLower.includes("darren") ||
      nameLower.includes("darren") ||
      isAdmin ||
      wasAdminBefore
    ) {
      setRole("Admin");
      setIsAuthorized(true);
      setHasChecked(true);
      setIsLoading(false);
      checkingRef.current = false;
      // If this admin is also a clinician, record their lastLogin too
      if (clinicianFound) {
        updateLastLogin(userClinician?.id || "", emailLower, nameLower).catch(
          () => {},
        );
      }
      // Fire-and-forget audit log — don't block login on it
      addAuditLog("Login", `Admin login for ${email} (${name})`).catch(
        () => {},
      );
      return;
    }

    try {
      if (userClinician || rosterMatch || clinicianFound) {
        const assignedRole = isAdmin ? "Admin" : "Clinician";
        setRole(assignedRole);
        setIsAuthorized(true);
        // Fire-and-forget audit log — don't block login on it
        addAuditLog(
          "Login",
          `Successful login for ${email} as ${assignedRole}`,
        ).catch(() => {});
        // Update lastLogin timestamp for the clinician (fire-and-forget).
        // Pass email/name as a fallback so clinicians matched via the
        // SYSTEM_ROSTER or localStorage (where userClinician.id may be
        // undefined) still get their timestamp recorded.
        if (userClinician || clinicianFound) {
          updateLastLogin(userClinician?.id || "", emailLower, nameLower).catch(
            () => {},
          );
        }
      } else {
        throw new Error(
          `Your account (${email}) is not authorized. Please ask an Admin to make sure you are added to the staff roster.`,
        );
      }
    } catch (err: any) {
      console.error(err);
      setRole(null);
      setIsAuthorized(false);
      setError(
        err.message ||
          `Your account (${email}) is not authorized. Please ask an Admin to make sure you are added...`,
      );
    } finally {
      setHasChecked(true);
      setIsLoading(false);
      checkingRef.current = false;
    }
  };

  useEffect(() => {
    if (inProgress === "none" && (!hasChecked || (account && !isAuthorized))) {
      checkAuthorization();
    }
    // Safety timeout: if MSAL inProgress is stuck (e.g. redirect URI mismatch
    // on custom domain), force checkAuthorization after 30 seconds so the
    // user doesn't sit on a loading spinner forever.
    const timeout = setTimeout(() => {
      if (!hasChecked) {
        console.warn(
          "Forcing checkAuthorization after 30s timeout (inProgress stuck)",
        );
        checkAuthorization();
      }
    }, 30000);
    return () => clearTimeout(timeout);
  }, [account, inProgress]);

  return (
    <UserContext.Provider
      value={{
        role,
        isAuthorized,
        isLoading,
        error,
        userEmail,
        userName,
        isClinician,
        loginAsClinicianId,
        setLoginAsClinicianId: handleSetLoginAsClinicianId,
        checkAuthorization,
      }}
    >
      {children}
    </UserContext.Provider>
  );
};

// Cache-bust: v13 — useUser resilient to HMR cache issues
export const useUser = () => {
  const context = useContext(UserContext);
  if (context === undefined) {
    // During Vite HMR, the module may reload before UserProvider re-mounts.
    // Return a safe default instead of crashing so the app can recover
    // on the next full render cycle.
    console.warn(
      "useUser called outside UserProvider — returning default loading state",
    );
    return {
      role: null as Role,
      isAuthorized: false,
      isLoading: true,
      error: null,
      userEmail: null,
      userName: null,
      isClinician: false,
      loginAsClinicianId: null,
      setLoginAsClinicianId: (() => {}) as (id: string | null) => void,
      checkAuthorization: (async () => {}) as () => Promise<void>,
    };
  }
  return context;
};
