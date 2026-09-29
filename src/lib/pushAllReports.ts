// pushAllReports — one-time "master sync" action for the admin who has all
// the reports in their localStorage. Pushes every local-only / unsynced
// report up to SharePoint so every other admin sees them immediately.
//
// Reuses saveAndSyncReport so the same "write localStorage first, then SP"
// flow applies. Returns a summary the UI can toast.
import {
  ImportedDocument,
  MonthlyVisitLog,
  ClinicianProfile,
  saveImportAsync,
  saveLogAsync,
} from "@/lib/calculations";
import { recalcLogsForDoc } from "@/lib/importSync";

export interface PushAllResult {
  nextImports: ImportedDocument[];
  updatedLogs: MonthlyVisitLog[];
  pushed: number;
  skipped: number;
  errors: string[];
}

const normalizeName = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/**
 * Push every local_ (unsynced) report in `imports` up to SharePoint.
 * Reports already on SharePoint (real id) are skipped. Uses the same
 * recalc + sync flow as a single upload so logs stay consistent.
 *
 * Also accepts an optional `forceAll` flag: when true, EVERY report is
 * re-pushed to SharePoint (even ones that already have a real id). This is
 * the "make my copy the master" recovery action when other admins can't see
 * reports that look synced on your machine.
 */
export async function pushAllReports(
  imports: ImportedDocument[],
  logs: MonthlyVisitLog[],
  clinicians: ClinicianProfile[],
  forceAll = false,
): Promise<PushAllResult> {
  const errors: string[] = [];
  let workingLogs = [...logs];
  let nextImports = [...imports];
  let pushed = 0;
  let skipped = 0;

  // Ensure the SharePoint lists + Data columns exist BEFORE we try to write.
  // If the list or column is missing, every saveImportAsync call would throw
  // and the reports would stay local_ forever — other admins see nothing.
  try {
    const { ensureAllDataColumns, ensureListExists } =
      await import("@/lib/sharepoint");
    await ensureListExists("ImportedReports");
    await ensureListExists("MonthlyLogs");
    await ensureAllDataColumns();
  } catch (e: any) {
    console.error("[pushAllReports] Could not ensure SP lists/columns", e);
    errors.push(
      `SharePoint setup failed: ${e?.message || e}. Check the ImportedReports & MonthlyLogs lists have a "Data" column.`,
    );
  }

  const unsynced = imports.filter(
    (d) => forceAll || d.id?.startsWith("local_") || (d as any).syncFailed,
  );

  if (unsynced.length === 0) {
    return {
      nextImports,
      updatedLogs: workingLogs,
      pushed: 0,
      skipped: imports.length,
      errors,
    };
  }

  for (const doc of unsynced) {
    const originalId = doc.id;
    try {
      // Recalculate logs for this doc across the full import set (latest wins).
      const { updatedLogs } = recalcLogsForDoc(
        doc,
        nextImports,
        workingLogs,
        clinicians,
      );
      workingLogs = updatedLogs;

      // Push the report file itself.
      const newId = await saveImportAsync(doc);
      if (newId && newId !== originalId) {
        doc.id = newId;
        nextImports = nextImports.map((d) =>
          d === doc || d.id === originalId ? { ...d, id: newId } : d,
        );
        pushed++;

        // Sync the affected logs for this report.
        const affectedCombos = Array.from(
          new Set(
            doc.data.map((r) => `${r.clinicianId}||${r.month}||${r.year}`),
          ),
        );
        for (const combo of affectedCombos) {
          const [cId, mStr, yStr] = combo.split("||");
          const m = parseInt(mStr);
          const y = parseInt(yStr);
          const log = workingLogs.find(
            (l) => l.clinicianId === cId && l.month === m && l.year === y,
          );
          if (log) {
            try {
              const logId = await saveLogAsync(log);
              if (logId && logId !== log.id) log.id = logId;
            } catch (e: any) {
              const name = clinicians.find((c) => c.id === cId)?.name || cId;
              errors.push(`Log (${name}, ${m + 1}/${y}): ${e?.message || e}`);
            }
          }
        }
      } else if (forceAll) {
        // forceAll: the report already had a real id, so saveImportAsync did
        // an UPDATE (returns the same id). Still count it as pushed so the
        // admin knows the data was re-written to SharePoint.
        pushed++;
      } else {
        // Save returned same id or nothing — treat as already synced.
        skipped++;
      }
    } catch (e: any) {
      errors.push(`${doc.filename}: ${e?.message || e}`);
    }
  }

  // Clear syncFailed flags on anything that succeeded.
  nextImports = nextImports.map((d) => {
    const { syncFailed, ...rest } = d as any;
    return rest;
  });

  return { nextImports, updatedLogs: workingLogs, pushed, skipped, errors };
}
