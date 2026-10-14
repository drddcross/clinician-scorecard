// MonthlySummaryCard — consolidates ALL uploaded attendance report data into
// a single table grouped by month, then clinician. Uses the latest upload per
// clinician-month (matching what feeds the scorecards) so admins can see and
// verify the full picture of every report's visit data at a glance.
import { useMemo, useState } from "react";
import type { ImportedDocument, ClinicianProfile } from "@/lib/calculations";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { CalendarDays } from "lucide-react";

const monthNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

interface RowAgg {
  clinicianName: string;
  clinicianId: string | null;
  month: number;
  year: number;
  show: number;
  noShow: number;
  cancel: number;
  lCancel: number;
  cCancel: number;
  sourceCount: number; // how many reports touched this clinician-month
  latestUpload: string; // ISO date of most recent report
}

interface MonthlySummaryCardProps {
  imports: ImportedDocument[];
  clinicians: ClinicianProfile[];
}

export function MonthlySummaryCard({
  imports,
  clinicians,
}: MonthlySummaryCardProps) {
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());

  // Aggregate the latest values per clinician-month across all imports.
  const rows = useMemo<RowAgg[]>(() => {
    const map = new Map<string, RowAgg>();
    const normalizeName = (n: string) =>
      n
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");

    for (const doc of imports) {
      for (const r of doc.data) {
        const key = `${r.clinicianId || normalizeName(r.clinicianName || "")}||${r.month}||${r.year}`;
        const existing = map.get(key);
        const docDate = new Date(doc.uploadDate).getTime();
        if (!existing) {
          map.set(key, {
            clinicianName: r.clinicianName,
            clinicianId: r.clinicianId ?? null,
            month: r.month,
            year: r.year,
            show: r.show || 0,
            noShow: r.noShow || 0,
            cancel: r.cancel || 0,
            lCancel: r.lCancel || 0,
            cCancel: r.cCancel || 0,
            sourceCount: 1,
            latestUpload: doc.uploadDate,
          });
        } else {
          // Keep the values from the most recently uploaded report for this
          // clinician-month (mirrors how logs are computed on scorecards).
          if (docDate > new Date(existing.latestUpload).getTime()) {
            existing.show = r.show || 0;
            existing.noShow = r.noShow || 0;
            existing.cancel = r.cancel || 0;
            existing.lCancel = r.lCancel || 0;
            existing.cCancel = r.cCancel || 0;
            existing.latestUpload = doc.uploadDate;
          }
          existing.sourceCount += 1;
        }
      }
    }

    // Resolve display name from clinician roster when possible.
    return Array.from(map.values()).map((r) => {
      const matched = r.clinicianId
        ? clinicians.find((c) => c.id === r.clinicianId)
        : clinicians.find(
            (c) => normalizeName(c.name) === normalizeName(r.clinicianName),
          );
      return {
        ...r,
        clinicianName: matched ? matched.name : r.clinicianName,
      };
    });
  }, [imports, clinicians]);

  // Group rows by month key "yyyy-mm"
  const grouped = useMemo(() => {
    const m = new Map<string, RowAgg[]>();
    for (const r of rows) {
      const key = `${r.year}-${String(r.month).padStart(2, "0")}`;
      if (!m.has(key)) m.set(key, []);
      m.get(key)!.push(r);
    }
    // sort months desc, clinicians alpha within
    return Array.from(m.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, rs]) => ({
        key,
        rows: rs.sort((a, b) => a.clinicianName.localeCompare(b.clinicianName)),
      }));
  }, [rows]);

  const toggleMonth = (key: string) => {
    setExpandedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const totalReports = imports.length;
  const totalRows = rows.length;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-primary" />
          Monthly Summary
        </CardTitle>
        <CardDescription>
          All visit data from uploaded attendance reports, grouped by month.
          Each clinician-month reflects the most recently uploaded report
          (matching the scorecards). Click a month to expand.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {totalRows === 0 ? (
          <p className="text-center text-muted-foreground py-6">
            No attendance report data uploaded yet.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              <Badge variant="secondary">{totalReports} report(s)</Badge>
              <Badge variant="secondary">{totalRows} clinician-month(s)</Badge>
            </div>
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader className="sticky top-0 bg-background z-10">
                  <TableRow>
                    <TableHead className="w-8"></TableHead>
                    <TableHead>Month</TableHead>
                    <TableHead>Clinicians</TableHead>
                    <TableHead className="text-right">Show</TableHead>
                    <TableHead className="text-right">No Show</TableHead>
                    <TableHead className="text-right">Cancel</TableHead>
                    <TableHead className="text-right">L-Cancel</TableHead>
                    <TableHead className="text-right">C-Cancel</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {grouped.map((g) => {
                    const totals = g.rows.reduce(
                      (acc, r) => ({
                        show: acc.show + r.show,
                        noShow: acc.noShow + r.noShow,
                        cancel: acc.cancel + r.cancel,
                        lCancel: acc.lCancel + r.lCancel,
                        cCancel: acc.cCancel + r.cCancel,
                      }),
                      {
                        show: 0,
                        noShow: 0,
                        cancel: 0,
                        lCancel: 0,
                        cCancel: 0,
                      },
                    );
                    const grandTotal =
                      totals.show +
                      totals.noShow +
                      totals.cancel +
                      totals.lCancel +
                      totals.cCancel;
                    const isExpanded = expandedMonths.has(g.key);
                    const [yr, mo] = g.key.split("-");
                    const monthLabel = `${monthNames[parseInt(mo) - 1]} ${yr}`;
                    return (
                      <>
                        <TableRow
                          key={g.key}
                          className="cursor-pointer hover:bg-muted/50 font-medium"
                          onClick={() => toggleMonth(g.key)}
                        >
                          <TableCell className="w-8">
                            <span className="text-muted-foreground">
                              {isExpanded ? "▼" : "▶"}
                            </span>
                          </TableCell>
                          <TableCell className="font-semibold">
                            {monthLabel}
                          </TableCell>
                          <TableCell>{g.rows.length}</TableCell>
                          <TableCell className="text-right text-primary font-semibold">
                            {totals.show}
                          </TableCell>
                          <TableCell className="text-right">
                            {totals.noShow}
                          </TableCell>
                          <TableCell className="text-right">
                            {totals.cancel}
                          </TableCell>
                          <TableCell className="text-right">
                            {totals.lCancel}
                          </TableCell>
                          <TableCell className="text-right">
                            {totals.cCancel}
                          </TableCell>
                          <TableCell className="text-right font-bold">
                            {grandTotal}
                          </TableCell>
                        </TableRow>
                        {isExpanded &&
                          g.rows.map((r, i) => {
                            const rowTotal =
                              r.show +
                              r.noShow +
                              r.cancel +
                              r.lCancel +
                              r.cCancel;
                            return (
                              <TableRow
                                key={`${g.key}-${i}`}
                                className="bg-muted/20"
                              >
                                <TableCell></TableCell>
                                <TableCell className="text-muted-foreground text-xs">
                                  {monthLabel}
                                </TableCell>
                                <TableCell className="pl-6">
                                  {r.clinicianName}
                                  {r.sourceCount > 1 && (
                                    <Badge
                                      variant="outline"
                                      className="ml-2 text-[10px]"
                                    >
                                      {r.sourceCount} reports
                                    </Badge>
                                  )}
                                </TableCell>
                                <TableCell className="text-right text-primary">
                                  {r.show}
                                </TableCell>
                                <TableCell className="text-right">
                                  {r.noShow}
                                </TableCell>
                                <TableCell className="text-right">
                                  {r.cancel}
                                </TableCell>
                                <TableCell className="text-right">
                                  {r.lCancel}
                                </TableCell>
                                <TableCell className="text-right">
                                  {r.cCancel}
                                </TableCell>
                                <TableCell className="text-right font-medium">
                                  {rowTotal}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                      </>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
