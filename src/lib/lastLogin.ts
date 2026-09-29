// Focused module for updating a clinician's lastLogin timestamp.
// Extracted from calculations.ts to keep that file manageable.
import { loadCliniciansAsync, saveClinicianAsync } from "./calculations";

const normalizeForMatch = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

// Update a clinician's lastLogin timestamp (called on login).
// Matches by clinicianId first, then falls back to email/name matching
// so clinicians authorized via the SYSTEM_ROSTER or localStorage fallback
// (where userClinician.id may be undefined) still get their timestamp saved.
export async function updateLastLogin(
  clinicianId: string,
  email?: string,
  name?: string,
): Promise<void> {
  try {
    const clinicians: any[] = await loadCliniciansAsync(false);
    let clinician = clinicians.find((c) => c.id === clinicianId);
    if (!clinician && (email || name)) {
      const normEmail = email ? normalizeForMatch(email) : "";
      const normName = name ? normalizeForMatch(name) : "";
      clinician = clinicians.find((c: any) => {
        const cEmail = normalizeForMatch(c.email || "");
        const cName = normalizeForMatch(c.name || "");
        if (cEmail && cEmail === normEmail) return true;
        if (cName && cName === normName) return true;
        if (
          cName &&
          normName &&
          (cName.includes(normName) || normName.includes(cName))
        )
          return true;
        return false;
      });
    }
    if (!clinician) return;
    const now = new Date().toISOString();
    clinician.lastLogin = now;

    // Persist to localStorage immediately so the timestamp survives even
    // if the SharePoint save fails or is slow. Use read-modify-write to
    // avoid clobbering other concurrent localStorage writes.
    try {
      const raw = localStorage.getItem("cacts_clinicians");
      if (raw) {
        const list = JSON.parse(raw);
        const idx = list.findIndex(
          (c: any) => c.id === clinician.id || c.name === clinician.name,
        );
        if (idx >= 0) {
          list[idx].lastLogin = now;
          localStorage.setItem("cacts_clinicians", JSON.stringify(list));
        }
      }
    } catch (e) {
      console.error("Failed to persist lastLogin to localStorage", e);
    }

    // Save to SharePoint in the background (don't block login)
    saveClinicianAsync(clinician).catch((e) =>
      console.error("Failed to update lastLogin", e),
    );
  } catch (e) {
    console.error("updateLastLogin failed", e);
  }
}
