// ReportSyncButton — shown in the admin Documents table next to unsynced
// (local-only / failed) attendance reports. Because every row already
// receives the FULL imports list, this single button doubles as the
// one-time "master sync": clicking it pushes ALL unsynced reports up to
// SharePoint so every other admin sees them immediately.
//
// It renders only on the FIRST unsynced row so you get exactly one button,
// not one per row. Reuses the shared pushAllReports helper so the logic
// (write localStorage first, then SP, persist real ids) stays in one place.
import { useState } from "react";
import { CloudUpload, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ImportedDocument,
  MonthlyVisitLog,
  ClinicianProfile,
  invalidateAllCaches,
} from "@/lib/calculations";
import { pushAllReports } from "@/lib/pushAllReports";

interface Props {
  doc: ImportedDocument;
  imports: ImportedDocument[];
  logs: MonthlyVisitLog[];
  clinicians: ClinicianProfile[];
  onSynced: (nextImports: ImportedDocument[]) => void;
}

const isUnsynced = (d: ImportedDocument) =>
  d.id?.startsWith("local_") || (d as any).syncFailed;

export function ReportSyncButton({
  doc,
  imports,
  logs,
  clinicians,
  onSynced,
}: Props) {
  const [busy, setBusy] = useState(false);

  const unsynced = imports.filter(isUnsynced);
  // Render only on the first unsynced row so the button appears once.
  const firstUnsyncedId = unsynced.length > 0 ? unsynced[0].id : null;
  if (unsynced.length > 0 && doc.id !== firstUnsyncedId) {
    return null;
  }

  const handleClick = async () => {
    const { toast } = await import("sonner");
    const loadingToast = toast.loading(
      `Pushing ${unsynced.length} report${unsynced.length === 1 ? "" : "s"} to all admins...`,
    );
    setBusy(true);
    try {
      const { nextImports, updatedLogs, pushed, skipped, errors } =
        await pushAllReports(imports, logs, clinicians, false);

      localStorage.setItem("cacts_imports", JSON.stringify(nextImports));
      localStorage.setItem("cacts_logs", JSON.stringify(updatedLogs));
      invalidateAllCaches();
      onSynced(nextImports);

      if (errors.length > 0) {
        toast.error("Some reports still not synced", {
          id: loadingToast,
          description: `${pushed} pushed, ${errors.length} failed. ${errors[0]}`,
          duration: 12000,
        });
      } else {
        toast.success("Reports synced for all admins", {
          id: loadingToast,
          description:
            pushed > 0
              ? `${pushed} report${pushed === 1 ? "" : "s"} pushed to SharePoint — now visible to everyone.`
              : "All reports were already synced.",
        });
      }
    } catch (err: any) {
      toast.error("Sync failed", {
        id: loadingToast,
        description: String(err?.message || err),
      });
    } finally {
      setBusy(false);
    }
  };

  const count = unsynced.length;
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={busy}
      onClick={handleClick}
      title="Push all unsynced reports to SharePoint so other admins can see them."
    >
      <CloudUpload className="h-4 w-4 mr-1" />
      {busy ? "Syncing..." : count > 1 ? `Push all (${count})` : "Push to all"}
    </Button>
  );
}

/**
 * Self-contained "Sync All Reports" button. Loads its own imports/logs/
 * clinicians from the async loaders (force-refreshed), pushes everything to
 * SharePoint, then invalidates caches so the page picks up the new state.
 *
 * Lives in the AdminTabsBar (Attendance Reports tab) so it's always visible
 * without needing props from the large AdminDashboard file. This is the
 * "make my copy the master" recovery action when other admins can't see
 * reports that look synced on your machine.
 */
export function SyncAllReportsButton() {
  const [busy, setBusy] = useState(false);

  const handleClick = async () => {
    const { toast } = await import("sonner");
    setBusy(true);
    const loadingToast = toast.loading("Loading reports from SharePoint...");
    try {
      // Force-refresh so we sync against the true shared state, not a stale
      // 5-minute cache.
      const { loadImportsAsync, loadLogsAsync, loadCliniciansAsync } =
        await import("@/lib/calculations");
      const [imports, logs, clinicians] = await Promise.all([
        loadImportsAsync(true),
        loadLogsAsync(true),
        loadCliniciansAsync(true),
      ]);

      toast.loading(
        `Re-syncing all ${imports.length} report${imports.length === 1 ? "" : "s"} to SharePoint...`,
        { id: loadingToast },
      );

      const { nextImports, updatedLogs, pushed, errors } = await pushAllReports(
        imports,
        logs,
        clinicians,
        true,
      );

      localStorage.setItem("cacts_imports", JSON.stringify(nextImports));
      localStorage.setItem("cacts_logs", JSON.stringify(updatedLogs));
      invalidateAllCaches();

      if (errors.length > 0) {
        toast.error("Some reports failed to sync", {
          id: loadingToast,
          description: `${pushed} re-synced, ${errors.length} failed. ${errors[0]}`,
          duration: 12000,
        });
      } else {
        toast.success("All reports re-synced", {
          id: loadingToast,
          description: `${pushed} report${pushed === 1 ? "" : "s"} re-written to SharePoint. Other admins will see them on their next refresh.`,
        });
      }
    } catch (err: any) {
      toast.error("Sync failed", {
        id: loadingToast,
        description: String(err?.message || err),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      variant="default"
      size="sm"
      disabled={busy}
      onClick={handleClick}
      title="Re-push every report to SharePoint so all admins see the latest data."
    >
      <RefreshCw className={`h-4 w-4 mr-2 ${busy ? "animate-spin" : ""}`} />
      {busy ? "Syncing all..." : "Sync All to SharePoint"}
    </Button>
  );
}
