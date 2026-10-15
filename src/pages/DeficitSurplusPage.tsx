// Deficit/Surplus page — shows every clinician's pace deficit or surplus hours.
// Deficit = how many visits/week they're short of the required pace, projected
// over the remaining weeks. Surplus = how many they're ahead.
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  ClinicianProfile,
  MonthlyVisitLog,
  getClinicianStats,
  GlobalSettings,
  ImportedDocument,
  loadSettingsAsync,
  loadCliniciansAsync,
  loadLogsAsync,
  loadImportsAsync,
  defaultSettings,
  getCurrentFiscalYearBounds,
} from "@/lib/calculations";
import { computeLatestReportEndDate as getLatestReportEndDate } from "@/lib/reportEndDate";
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
import { Button } from "@/components/ui/button";
import { ArrowLeft, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";
import { format } from "date-fns";

export default function DeficitSurplusPage() {
  const currentDate = new Date();
  const fyBounds = getCurrentFiscalYearBounds(currentDate);
  const [settings, setSettings] = useState<GlobalSettings>(defaultSettings);
  const [clinicians, setClinicians] = useState<ClinicianProfile[]>([]);
  const [logs, setLogs] = useState<MonthlyVisitLog[]>([]);
  const [imports, setImports] = useState<ImportedDocument[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadData = async (forceRefresh = false) => {
    setIsLoading(true);
    try {
      const [s, c, i, l] = await Promise.all([
        loadSettingsAsync(forceRefresh).catch(() => null),
        loadCliniciansAsync(forceRefresh).catch(() => [] as any[]),
        loadImportsAsync(forceRefresh).catch(() => [] as any[]),
        loadLogsAsync(forceRefresh).catch(() => [] as any[]),
      ]);
      if (s) setSettings(s);
      setClinicians(c as ClinicianProfile[]);
      setImports(i as ImportedDocument[]);
      setLogs(l as MonthlyVisitLog[]);
    } catch (e) {
      console.error("Load failed", e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData(false);
  }, []);

  const latestReportEndDate = getLatestReportEndDate(imports);

  const normalizeName = (n: string) =>
    n
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");

  const rows = clinicians
    .filter((c) => c.isActive !== false)
    .map((c) => {
      const clinicianLogs = logs.filter((l) => {
        if (l.clinicianId === c.id) return true;
        if (
          l.clinicianName &&
          normalizeName(l.clinicianName) === normalizeName(c.name)
        )
          return true;
        return false;
      });
      const stats = getClinicianStats(
        c,
        clinicianLogs,
        currentDate,
        settings,
        latestReportEndDate,
      );

      const isPartTime = c.employmentType === "Part-Time";
      // For full-timers: deficit/surplus based on pace vs original pace (Req/48).
      // diffPerWeek = paceNeeded - requiredPace (positive = behind, negative = ahead)
      const requiredPace = (stats.effectiveReq || 0) / 48;
      const paceNeeded = stats.visitsPerWeekNeeded || 0;
      const diffPerWeek = isPartTime ? 0 : paceNeeded - requiredPace;
      const totalDiff = diffPerWeek * (stats.weeksRemaining || 0);
      const isBehind = diffPerWeek > 0;
      const isAhead = diffPerWeek < 0;

      return {
        profile: c,
        isPartTime,
        requiredPace,
        paceNeeded,
        diffPerWeek,
        totalDiff,
        isBehind,
        isAhead,
        status: stats.status,
        weeksRemaining: stats.weeksRemaining || 0,
      };
    })
    .sort((a, b) => a.profile.name.localeCompare(b.profile.name));

  const totalDeficit = rows
    .filter((r) => r.isBehind)
    .reduce((sum, r) => sum + r.totalDiff, 0);
  const totalSurplus = rows
    .filter((r) => r.isAhead)
    .reduce((sum, r) => sum + Math.abs(r.totalDiff), 0);
  const behindCount = rows.filter((r) => r.isBehind).length;
  const aheadCount = rows.filter((r) => r.isAhead).length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Deficit & Surplus Hours
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Pace deficit or surplus for each clinician, projected over the
            remaining weeks. As of{" "}
            {latestReportEndDate
              ? format(latestReportEndDate, "MMM d, yyyy")
              : "last month end"}
            .
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadData(true)}
            disabled={isLoading}
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link to="/admin">
              <ArrowLeft className="h-4 w-4 mr-2" /> Back to Dashboard
            </Link>
          </Button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Clinicians Behind
            </CardTitle>
            <TrendingDown className="h-4 w-4 text-red-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">{behindCount}</div>
            <p className="text-xs text-muted-foreground">Running a deficit</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Clinicians Ahead
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-green-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {aheadCount}
            </div>
            <p className="text-xs text-muted-foreground">Running a surplus</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Total Deficit (visits)
            </CardTitle>
            <TrendingDown className="h-4 w-4 text-red-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">
              {totalDeficit.toFixed(1)}
            </div>
            <p className="text-xs text-muted-foreground">
              Across all behind clinicians
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Total Surplus (visits)
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-green-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {totalSurplus.toFixed(1)}
            </div>
            <p className="text-xs text-muted-foreground">
              Across all ahead clinicians
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Clinician Breakdown</CardTitle>
          <CardDescription>
            Deficit/surplus = (pace needed − original pace) × weeks remaining.
            Original pace = requirement ÷ 48. Part-time clinicians are tracked
            by weekly pace target, not annual deficit.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              Loading clinician data…
            </p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              No active clinicians found.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Clinician</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Original Pace</TableHead>
                  <TableHead className="text-right">Pace Needed</TableHead>
                  <TableHead className="text-right">Diff / Week</TableHead>
                  <TableHead className="text-right">Weeks Left</TableHead>
                  <TableHead className="text-right">Total Deficit</TableHead>
                  <TableHead className="text-right">Total Surplus</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.profile.id}>
                    <TableCell className="font-medium">
                      {r.profile.name}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-xs">
                        {r.isPartTime ? "Part-Time" : "Full-Time"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {r.isPartTime ? "—" : r.requiredPace.toFixed(1)}
                    </TableCell>
                    <TableCell className="text-right">
                      {r.isPartTime ? "—" : r.paceNeeded.toFixed(1)}
                    </TableCell>
                    <TableCell className="text-right">
                      {r.isPartTime ? (
                        "—"
                      ) : (
                        <span
                          className={
                            r.isBehind
                              ? "text-red-600 font-medium"
                              : r.isAhead
                                ? "text-green-600 font-medium"
                                : ""
                          }
                        >
                          {Math.abs(r.diffPerWeek).toFixed(1)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {r.isPartTime ? "—" : r.weeksRemaining.toFixed(1)}
                    </TableCell>
                    <TableCell className="text-right">
                      {r.isPartTime || !r.isBehind ? (
                        "—"
                      ) : (
                        <span className="text-red-600 font-bold">
                          {Math.abs(r.totalDiff).toFixed(1)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {r.isPartTime || !r.isAhead ? (
                        "—"
                      ) : (
                        <span className="text-green-600 font-bold">
                          {Math.abs(r.totalDiff).toFixed(1)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {r.isPartTime ? (
                        <Badge variant="secondary" className="text-xs">
                          Pace-tracked
                        </Badge>
                      ) : r.isBehind ? (
                        <Badge variant="destructive" className="text-xs">
                          Behind
                        </Badge>
                      ) : r.isAhead ? (
                        <Badge className="bg-green-500 hover:bg-green-600 text-white text-xs">
                          Ahead
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-xs">
                          On Target
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
