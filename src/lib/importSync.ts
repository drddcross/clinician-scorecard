// Focused helper for syncing an imported attendance report + its derived logs
// to SharePoint. Extracted from AdminDashboard so the dashboard stays lean.
//
// Why this exists: previously, saveImportAsync/saveLogAsync SWALLOWED SharePoint
// errors silently, so an admin's upload looked like it succeeded on their own
// screen (localStorage) but never reached SharePoint — other users saw nothing.
// This helper writes localStorage FIRST (so the admin never loses their work),
// then attempts the SharePoint sync and returns a clear list of failures so
// the UI can surface them honestly.

import {
  ImportedDocument,
  MonthlyVisitLog,
  ClinicianProfile,
  saveImportAsync,
  saveLogAsync,
} from "@/lib/calculations";

export interface SyncResult {
  /** New import list to persist to localStorage + state (includes SP IDs once known). */
  nextImports: ImportedDocument[];
  /** New logs list to persist to localStorage + state. */
  updatedLogs: MonthlyVisitLog[];
  /** Clinician/month combos touched by this report. */
  affectedCombos: string[];
  /** Per-item SharePoint failures (empty array = fully synced). */
  errors: string[];
}

const normalizeName = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/**
 * Recalculate logs for every clinician/month combo touched by `updatedDoc`,
 * across ALL known imports (latest report wins — replace, not add).
 */
export function recalcLogsForDoc(
  updatedDoc: ImportedDocument,
  allImports: ImportedDocument[],
  existingLogs: MonthlyVisitLog[],
  clinicians: ClinicianProfile[],
): { updatedLogs: MonthlyVisitLog[]; affectedCombos: string[] } {
  const validRows = updatedDoc.data.filter((r) => r.clinicianId !== null);
  const updatedLogs = [...existingLogs];

  const affectedCombos = Array.from(
    new Set(validRows.map((r) => `${r.clinicianId}||${r.month}||${r.year}`)),
  );

  for (const combo of affectedCombos) {
    const parts = combo.split("||");
    const cId = parts[0];
    const m = parseInt(parts[1]);
    const y = parseInt(parts[2]);

    const relevantImports = allImports
      .filter((doc) =>
        doc.data.some(
          (r) => r.clinicianId === cId && r.month === m && r.year === y,
        ),
      )
      .sort(
        (a, b) =>
          new Date(b.uploadDate).getTime() - new Date(a.uploadDate).getTime(),
      );

    const totals = {
      show: 0,
      noShow: 0,
      cancel: 0,
      lCancel: 0,
      cCancel: 0,
    };
    if (relevantImports.length > 0) {
      relevantImports[0].data.forEach((row) => {
        if (row.clinicianId === cId && row.month === m && row.year === y) {
          totals.show += row.show;
          totals.noShow += row.noShow;
          totals.cancel += row.cancel;
          totals.lCancel += row.lCancel;
          totals.cCancel += row.cCancel;
        }
      });
    }

    const clinicianForLog = clinicians.find((c) => c.id === cId);
    const clinicianName =
      clinicianForLog?.name ||
      updatedDoc.data.find((r) => r.clinicianId === cId)?.clinicianName ||
      "";

    let existingLogIndex = updatedLogs.findIndex(
      (l) => l.clinicianId === cId && l.month === m && l.year === y,
    );
    if (existingLogIndex < 0 && clinicianName) {
      const normName = normalizeName(clinicianName);
      existingLogIndex = updatedLogs.findIndex(
        (l) =>
          l.clinicianName &&
          normalizeName(l.clinicianName) === normName &&
          l.month === m &&
          l.year === y,
      );
      if (existingLogIndex >= 0) {
        updatedLogs[existingLogIndex] = {
          ...updatedLogs[existingLogIndex],
          clinicianId: cId,
        };
      }
    }

    if (existingLogIndex >= 0) {
      updatedLogs[existingLogIndex] = {
        ...updatedLogs[existingLogIndex],
        ...totals,
        clinicianId: cId,
        clinicianName:
          clinicianName || updatedLogs[existingLogIndex].clinicianName,
      };
    } else {
      updatedLogs.push({
        id: "local_" + Math.random().toString(36).substr(2, 9),
        clinicianId: cId,
        clinicianName,
        month: m,
        year: y,
        ...totals,
      });
    }
  }

  return { updatedLogs, affectedCombos };
}

/**
 * Full save flow:
 *   1. Write localStorage first (never lose the admin's work).
 *   2. Attempt SharePoint sync for the doc + each affected log.
 *   3. Return a clear list of failures.
 */
export async function saveAndSyncReport(
  updatedDoc: ImportedDocument,
  originalDocId: string,
  currentImports: ImportedDocument[],
  currentLogs: MonthlyVisitLog[],
  clinicians: ClinicianProfile[],
): Promise<SyncResult> {
  const errors: string[] = [];

  // STEP 1 — localStorage FIRST
  const nextImports = currentImports.find((d) => d.id === originalDocId)
    ? currentImports.map((d) => (d.id === originalDocId ? updatedDoc : d))
    : [updatedDoc, ...currentImports];

  const { updatedLogs, affectedCombos } = recalcLogsForDoc(
    updatedDoc,
    nextImports,
    currentLogs,
    clinicians,
  );

  // STEP 2 — SharePoint sync (doc)
  let savedDocId = updatedDoc.id;
  try {
    savedDocId = await saveImportAsync(updatedDoc);
    if (savedDocId && savedDocId !== updatedDoc.id) {
      updatedDoc.id = savedDocId;
      // Refresh nextImports with the new SP ID
      for (let i = 0; i < nextImports.length; i++) {
        if (
          nextImports[i] === updatedDoc ||
          nextImports[i].id === originalDocId
        ) {
          nextImports[i] = updatedDoc;
        }
      }
    }
  } catch (e: any) {
    console.error("SP sync failed for import doc", e);
    errors.push(`Report file: ${e?.message || e}`);
  }

  // STEP 2b — SharePoint sync (logs)
  for (const combo of affectedCombos) {
    const parts = combo.split("||");
    const cId = parts[0];
    const m = parseInt(parts[1]);
    const y = parseInt(parts[2]);
    const log = updatedLogs.find(
      (l) => l.clinicianId === cId && l.month === m && l.year === y,
    );
    if (log) {
      try {
        const newId = await saveLogAsync(log);
        if (newId && newId !== log.id) {
          log.id = newId;
        }
      } catch (e: any) {
        console.error("SP sync failed for log", e);
        const name = clinicians.find((c) => c.id === cId)?.name || cId;
        errors.push(`Log (${name}, ${m + 1}/${y}): ${e?.message || e}`);
      }
    }
  }

  return { nextImports, updatedLogs, affectedCombos, errors };
}

/**
 * Retry only the SharePoint sync (localStorage already has the data).
 * Used after the admin fixes the root cause (e.g. adds the Data column).
 */
export async function retrySyncReport(
  doc: ImportedDocument,
  combos: string[],
  clinicians: ClinicianProfile[],
  logs: MonthlyVisitLog[],
): Promise<string[]> {
  const errors: string[] = [];
  try {
    const newId = await saveImportAsync(doc);
    if (newId && newId !== doc.id) doc.id = newId;
  } catch (e: any) {
    errors.push(`Report file: ${e?.message || e}`);
  }
  for (const combo of combos) {
    const parts = combo.split("||");
    const cId = parts[0];
    const m = parseInt(parts[1]);
    const y = parseInt(parts[2]);
    const log = logs.find(
      (l) => l.clinicianId === cId && l.month === m && l.year === y,
    );
    if (log) {
      try {
        await saveLogAsync(log);
      } catch (e: any) {
        const name = clinicians.find((c) => c.id === cId)?.name || cId;
        errors.push(`Log (${name}, ${m + 1}/${y}): ${e?.message || e}`);
      }
    }
  }
  return errors;
}
