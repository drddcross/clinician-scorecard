import { Configuration, PublicClientApplication } from "@azure/msal-browser";

export const msalConfig: Configuration = {
  auth: {
    clientId: "b1f8037e-b616-4523-936d-941c5a3dde85",
    authority:
      "https://login.microsoftonline.com/369479ea-b6f9-4bf6-b115-ac207690bc0e",
    redirectUri: window.location.origin,
  },
  cache: {
    cacheLocation: "localStorage",
  },
};

export const loginRequest = {
  scopes: ["User.Read", "Sites.ReadWrite.All", "Mail.Send"],
};

export const msalInstance = new PublicClientApplication(msalConfig);

// Export a promise so main.tsx can wait for initialization before rendering.
export const msalInitPromise = msalInstance.initialize();

// Clear only MSAL auth keys + the impersonation flag — preserves app data
// (clinicians, settings, logs, imports). Used as a fallback when the clean
// logout redirect fails.
function clearMsalCache() {
  const keysToRemove: string[] = [];
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (key && (key.startsWith("msal.") || key.startsWith("cacts_login_as"))) {
      keysToRemove.push(key);
    }
  }
  keysToRemove.forEach((k) => localStorage.removeItem(k));
  sessionStorage.clear();
}

// Emergency sign-out: callable from anywhere, even if React fails to mount.
// Only clears MSAL auth keys — preserves app data (clinicians, settings, logs, imports).
export const emergencySignOut = async () => {
  try {
    // Capture the account FIRST (before any cache clearing) so logoutRedirect
    // can actually end the Microsoft server session. Clearing the cache
    // before logoutRedirect leaves MSAL in a broken half-state where the
    // next sign-in attempt hangs forever.
    const account = msalInstance.getActiveAccount();
    if (account) {
      // logoutRedirect clears the MSAL cache itself and navigates to the
      // Microsoft logout page, then back here. Code below won't run on success.
      await msalInstance.logoutRedirect({ account });
      return;
    }
    // No active account — just clear the local cache and reload.
    clearMsalCache();
    window.location.href = window.location.origin;
  } catch (e) {
    console.error("Emergency signout failed", e);
    clearMsalCache();
    window.location.href = window.location.origin;
  }
};

// Expose globally so it can be called from the browser console if needed
if (typeof window !== "undefined") {
  (window as any).emergencySignOut = emergencySignOut;
}
