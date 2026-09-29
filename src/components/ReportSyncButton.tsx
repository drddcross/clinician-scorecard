// ReportSyncButton — a small action button shown on local-only (unsynced)
// attendance reports in the admin Documents table. Pushes a report that's
// currently stuck in this admin's localStorage up to SharePoint so every
// other admin can see it. Reuses the shared sync helper so the logic stays
// in one place.
import { useState } from "react";
import { CloudUpload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ImportedDocument,
  MonthlyVisitLog,
  ClinicianProfile,
  invalidateAllCaches,
} from "@/lib/calculations";
import { saveAndSyncReport } from "@/lib/importSync";

interface Props {
  doc: ImportedDocument;
  imports: ImportedDocument[];
  logs: MonthlyVisitLog[];
  clinicians: ClinicianProfile[];
  onSynced: (nextImports: ImportedDocument[]) => void;
}

export function ReportSyncButton({
  doc,
  imports,
  logs,
  clinicians,
  onSynced,
}: Props) {
  const [busy, setBusy] = useState(false);

  const handleClick = async () => {
    const { toast } = await import("sonner");
    const loadingToast = toast.loading("Pushing report to all admins...");
    setBusy(true);
    try {
      const { nextImports, errors } = await saveAndSyncReport(
        doc,
        doc.id,
        imports,
        logs,
        clinicians,
      );
      localStorage.setItem("cacts_imports", JSON.stringify(nextImports));
      invalidateAllCaches();
      onSynced(nextImports);
      if (errors.length > 0) {
        toast.error("Still not synced for other admins", {
          id: loadingToast,
          description: errors[0],
          duration: 10000,
        });
      } else {
        toast.success("Report synced for all admins", {
          id: loadingToast,
          description: `${doc.filename} is now visible to everyone.`,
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
      variant="outline"
      size="sm"
      disabled={busy}
      onClick={handleClick}
      title="This report is only saved locally. Click to push it to SharePoint so other admins can see it."
    >
      <CloudUpload className="h-4 w-4 mr-1" />
      {busy ? "Syncing..." : "Push to all"}
    </Button>
  );
}
