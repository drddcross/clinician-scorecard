// importLoading — extracted from calculations.ts to keep that file lean.
// Handles loading imported attendance reports (the "ImportedReports"
// SharePoint list + localStorage fallback) and, crucially, PUSHES any
// local-only reports up to SharePoint so every admin sees them.
//
// This fixes the bug where a report one admin uploaded only showed for that
// admin: the old merge did a fire-and-forget push that never persisted the
// real SharePoint id, so the report stayed "local_" forever and never
// reached the shared list.
import type { ImportedDocument } from "@/lib/calculations";

// Module-level cache + helpers (moved here from calculations.ts).
let _importsCache: ImportedDocument[] | null = null;
let _importsCacheTime = 0;

export function getImportsCache(): ImportedDocument[] | null {
  return _importsCache;
}
export function getImportsCacheTime(): number {
  return _importsCacheTime;
}
export function setImportsCache(list: ImportedDocument[] | null) {
  _importsCache = list;
  if (list) _importsCacheTime = Date.now();
}
export function clearImportsCache() {
  _importsCache = null;
}

/**
 * Load imported reports, merging SharePoint (shared truth) with localStorage
 * (offline fallback). Pushes local-only reports to SP and persists the real
 * id back to localStorage so they're visible to all admins.
 *
 * `forceRefresh`: ignore the 5-minute cache (but allow a 4s grace window so
 * in-app navigation between pages doesn't refetch).
 */
export async function loadImportsAsync(
  forceRefresh: boolean,
  opts: {
    saveImportAsync: (doc: ImportedDocument) => Promise<string | undefined>;
  },
): Promise<ImportedDocument[]> {
  if (
    _importsCache &&
    (!forceRefresh || Date.now() - _importsCacheTime < 4000) &&
    Date.now() - _importsCacheTime < 300000
  ) {
    return _importsCache;
  }

  let spImports: ImportedDocument[] = [];
  try {
    const { fetchSharePointList, findDataColumn } =
      await import("@/lib/sharepoint");
    const items = await fetchSharePointList("ImportedReports");
    if (items.length > 0) {
      const dataCol = await findDataColumn("ImportedReports");
      spImports = items.map((doc: any) => {
        let parsed: any = {};
        const jsonStr = dataCol
          ? doc[dataCol] || doc.Data || doc.ImportData || doc.ClinicianIds
          : doc.Data || doc.ImportData || doc.ClinicianIds;
        if (jsonStr) {
          try {
            parsed = JSON.parse(jsonStr);
          } catch (e) {}
        }
        return {
          id: doc.id,
          filename: parsed.filename || doc.Title || "Unknown",
          uploadDate: parsed.uploadDate || new Date().toISOString(),
          month: Number(parsed.month) || 0,
          year: Number(parsed.year) || new Date().getFullYear(),
          reportStartDate: parsed.reportStartDate || undefined,
          reportEndDate: parsed.reportEndDate || undefined,
          data: parsed.data || [],
        };
      });
    }
  } catch (e) {
    console.error("Failed to load imports from SharePoint", e);
  }

  let localImports: ImportedDocument[] = [];
  const saved = localStorage.getItem("cacts_imports");
  if (saved) {
    try {
      localImports = JSON.parse(saved);
    } catch (e) {}
  }

  // Merge: PREFER SHAREPOINT (shared truth). For local-only reports, actually
  // push to SP and persist the real id back so other admins see them.
  let finalMerged: ImportedDocument[];
  const pushedLocal = [...localImports];
  if (spImports.length > 0) {
    finalMerged = [...spImports];
    for (let i = 0; i < pushedLocal.length; i++) {
      const li = pushedLocal[i];
      const inSP = finalMerged.find(
        (r) =>
          r.filename === li.filename &&
          r.month === li.month &&
          r.year === li.year,
      );
      if (inSP) continue;
      if (li.data?.length && li.id?.startsWith("local_")) {
        try {
          const newId = await opts.saveImportAsync(li);
          if (newId && newId !== li.id) {
            pushedLocal[i] = { ...li, id: newId };
            finalMerged.push(pushedLocal[i]);
          } else {
            finalMerged.push(li);
          }
        } catch (e) {
          console.error(
            `[loadImportsAsync] SP push failed for "${li.filename}"`,
            e,
          );
          (li as any).syncFailed = true;
          finalMerged.push(li);
        }
      } else {
        finalMerged.push(li);
      }
    }
    // Persist real ids so reports aren't re-pushed every load.
    try {
      localStorage.setItem("cacts_imports", JSON.stringify(pushedLocal));
    } catch {}
  } else {
    finalMerged = [...localImports];
  }

  // SAFETY: never overwrite localStorage with empty data if we have local.
  if (finalMerged.length === 0 && localImports.length > 0) {
    finalMerged = localImports;
  }
  try {
    const currentRaw = localStorage.getItem("cacts_imports");
    if (!currentRaw || JSON.stringify(finalMerged) !== currentRaw) {
      localStorage.setItem("cacts_imports", JSON.stringify(finalMerged));
    }
  } catch (e) {
    localStorage.setItem("cacts_imports", JSON.stringify(finalMerged));
  }
  _importsCache = finalMerged;
  _importsCacheTime = Date.now();
  return finalMerged;
}

/** Retry pushing a single report to SharePoint. Used by the "Push to all"
 * button in the admin Documents table. */
export async function retryReportSync(
  doc: ImportedDocument,
  saveImportAsync: (doc: ImportedDocument) => Promise<string | undefined>,
): Promise<{ id: string; errors: string[] }> {
  const errors: string[] = [];
  let id = doc.id;
  try {
    const newId = await saveImportAsync(doc);
    if (newId) id = newId;
  } catch (e: any) {
    errors.push(`Report file: ${e?.message || e}`);
  }
  return { id, errors };
}
