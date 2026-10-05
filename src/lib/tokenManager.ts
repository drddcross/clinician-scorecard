// Centralized MSAL token acquisition with resilient fallbacks.
// Silent acquisition (hidden iframe) frequently hangs right after a fresh
// sign-in or when third-party cookies are blocked. This module retries
// silently, then falls back to an interactive redirect so the user is never
// permanently blocked with "0 re-synced, N failed" errors.
import { msalInstance, loginRequest } from "./msalConfig";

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

// MSAL throws several timeout-ish errors when silent acquisition (hidden
// iframe) can't complete: our custom "Token acquisition timed out after Ns",
// MSAL's own "timed_out", and "monitor_window_timeout". Treat ALL of these
// as "silent failed, try interactive" — never surface them to the user.
function isSilentTimeoutError(e: any): boolean {
  const msg = (e?.message || String(e)).toLowerCase();
  return (
    msg.includes("timed out") ||
    msg.includes("timed_out") ||
    msg.includes("monitor_window_timeout") ||
    msg.includes("interaction_in_progress") ||
    msg.includes("silent")
  );
}

let interactiveFallbackInProgress = false;

export async function getAccessToken(): Promise<string> {
  // First attempt: silent, 30s timeout.
  try {
    return await acquireTokenSilentWithTimeout(30000);
  } catch (e: any) {
    if (!isSilentTimeoutError(e)) throw e;
  }

  // Timed out once. Retry silent (the cache may have warmed in the meantime).
  console.warn("[getAccessToken] First attempt timed out, retrying silent...");
  try {
    return await acquireTokenSilentWithTimeout(30000);
  } catch (e: any) {
    if (!isSilentTimeoutError(e)) throw e;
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
