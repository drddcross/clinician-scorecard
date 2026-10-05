// DemoMonthlyBreakdownPage — demo version using mock data (read-only).
import { useState, Fragment } from "react";
import { useMockClinicianData } from "@/hooks/useMockClinicianData";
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
import { ChevronDown, ChevronRight } from "lucide-react";
import { format as dateFnsFormat } from "date-fns";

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

export default function DemoMonthlyBreakdownPage() {
  const { profile, fyBounds, clinicianLogs, getShortVisitsForMonth } =
    useMockClinicianData();
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());

  const toggleMonth = (key: string) => {
    setExpandedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Monthly Breakdown</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Visit logs for {fyBounds.name} — {profile.name}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Monthly Breakdown</CardTitle>
          <CardDescription>
            Short visits reduce the total: 30 min = 0.5 visit, 45 min = 0.75
            visit (a full visit = 60 min). Click a month row to see short visit
            details.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8"></TableHead>
                <TableHead>Month</TableHead>
                <TableHead className="text-right">Show</TableHead>
                <TableHead className="text-right">No Show</TableHead>
                <TableHead className="text-right">Cancel</TableHead>
                <TableHead className="text-right">L-Cancel</TableHead>
                <TableHead className="text-right">C-Cancel</TableHead>
                <TableHead className="text-right">Short Visits</TableHead>
                <TableHead className="text-right">Adj. Total</TableHead>
                <TableHead className="text-right">Total Visits</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {clinicianLogs
                .sort((a, b) => b.year - a.year || b.month - a.month)
                .map((log) => {
                  const rawTotal =
                    log.show +
                    log.noShow +
                    log.cancel +
                    log.lCancel +
                    log.cCancel;
                  const svData = getShortVisitsForMonth(log.month, log.year);
                  const shortCount = svData?.shortVisits || 0;
                  const visitEquiv = svData?.visitEquivalent || 0;
                  const adjustedTotal = Math.max(0, rawTotal - visitEquiv);
                  const rowKey = `${log.year}-${log.month}`;
                  const isExpanded = expandedMonths.has(rowKey);
                  const hasDetails = svData && svData.details.length > 0;
                  return (
                    <Fragment key={log.id}>
                      <TableRow
                        className="cursor-pointer hover:bg-muted/50"
                        onClick={() => hasDetails && toggleMonth(rowKey)}
                      >
                        <TableCell className="w-8">
                          {hasDetails && (
                            <button className="text-muted-foreground hover:text-foreground">
                              {isExpanded ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronRight className="h-4 w-4" />
                              )}
                            </button>
                          )}
                        </TableCell>
                        <TableCell className="font-medium">
                          {monthNames[log.month]} {log.year}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-primary">
                          {log.show}
                        </TableCell>
                        <TableCell className="text-right">
                          {log.noShow}
                        </TableCell>
                        <TableCell className="text-right">
                          {log.cancel}
                        </TableCell>
                        <TableCell className="text-right">
                          {log.lCancel}
                        </TableCell>
                        <TableCell className="text-right">
                          {log.cCancel}
                        </TableCell>
                        <TableCell className="text-right text-amber-600 font-medium">
                          {shortCount}
                          {visitEquiv > 0 && (
                            <span className="text-xs text-muted-foreground ml-1">
                              (-{visitEquiv.toFixed(2)})
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right text-muted-foreground">
                          {adjustedTotal.toFixed(2)}
                        </TableCell>
                        <TableCell className="text-right font-semibold">
                          {rawTotal}
                        </TableCell>
                      </TableRow>
                      {isExpanded && hasDetails && (
                        <TableRow className="bg-muted/20">
                          <TableCell colSpan={10} className="py-3">
                            <div className="space-y-2">
                              <span className="text-sm font-medium">
                                Short Visit Details ({svData!.details.length})
                              </span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {svData!.details.map((d) => (
                                  <div
                                    key={d.id}
                                    className="flex items-center justify-between border rounded-md px-3 py-2 bg-background text-sm"
                                  >
                                    <div>
                                      <span className="font-medium">
                                        {d.clientIdentifier || "—"}
                                      </span>
                                      <span className="text-muted-foreground ml-2">
                                        {d.date
                                          ? dateFnsFormat(
                                              new Date(d.date),
                                              "MMM d",
                                            )
                                          : "—"}
                                      </span>
                                      <Badge
                                        variant="outline"
                                        className="ml-2 text-xs"
                                      >
                                        {d.duration}
                                      </Badge>
                                      {d.source === "manual" && (
                                        <Badge
                                          variant="secondary"
                                          className="ml-1 text-xs"
                                        >
                                          Manual
                                        </Badge>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
