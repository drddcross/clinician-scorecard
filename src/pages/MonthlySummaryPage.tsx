// MonthlySummaryPage — standalone admin page showing all uploaded attendance
// report data consolidated by month. Loads imports + clinicians directly.
import { useEffect, useState } from "react";
import {
  loadImportsAsync,
  loadCliniciansAsync,
  type ImportedDocument,
  type ClinicianProfile,
} from "@/lib/calculations";
import { MonthlySummaryCard } from "@/components/MonthlySummaryCard";

export default function MonthlySummaryPage() {
  const [imports, setImports] = useState<ImportedDocument[]>([]);
  const [clinicians, setClinicians] = useState<ClinicianProfile[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [imp, cl] = await Promise.all([
          loadImportsAsync(false).catch(() => [] as ImportedDocument[]),
          loadCliniciansAsync(false).catch(() => [] as ClinicianProfile[]),
        ]);
        setImports(imp);
        setClinicians(cl);
      } catch (e) {
        console.error("Failed to load monthly summary data", e);
      }
      setLoading(false);
    }
    load();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Monthly Summary</h1>
        <p className="text-muted-foreground text-sm mt-1">
          All visit data from uploaded attendance reports, grouped by month.
        </p>
      </div>
      <MonthlySummaryCard imports={imports} clinicians={clinicians} />
    </div>
  );
}
