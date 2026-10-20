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
import {
  ArrowLeft,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Activity,
  Gauge,
  Target,
  Download,
} from "lucide-react";
import { format } from "date-fns";
import { exportDeficitSurplusCsv } from "@/lib/deficitSurplusCsv";
import { computePaceProjection } from "@/lib/paceProjection";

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
      // Pace is projected through Nov 30 (48-week working year). December is a
      // free month — visits count through Dec 31, but deficit/surplus only
      // runs through Nov 30.
      const pace = computePaceProjection(
        c,
        clinicianLogs,
        currentDate,
        settings,
        latestReportEndDate,
      );
      const requiredPace = pace.requiredPace;
      const paceNeeded = pace.visitsPerWeekNeeded;
      const diffPerWeek = isPartTime ? 0 : pace.diffPerWeek;
      const totalDiff = diffPerWeek * pace.weeksRemaining;
      const isBehind = pace.isBehind;
      const isAhead = pace.isAhead;

      // Derive status from the SAME pace projection used for the
      // surplus/deficit columns (not the legacy getClinicianStats status,
      // which uses earned-since-proration + Dec 31 weeks and can disagree
      // with the projection). Mirrors StatusPaceCard's projectedStatus.
      const projectedStatus = (() => {
        if (isPartTime) return stats.status;
        if (stats.status === "Inactive") return "Inactive";
        if (stats.status === "Onboarding") return "Onboarding";
        // Full-timers are only "On Pace" or "Behind" — never "Requirement Met".
        return pace.visitsPerWeekNeeded > pace.requiredPace
          ? "Behind"
          : "On Pace";
      })();

      return {
        profile: c,
        isPartTime,
        requiredPace,
        paceNeeded,
        diffPerWeek,
        totalDiff,
        isBehind,
        isAhead,
        status: projectedStatus,
        weeksRemaining: pace.weeksRemaining,
      };
    })
    .sort((a, b) => a.profile.name.localeCompare(b.profile.name));

  const fullTimeRows = rows.filter((r) => !r.isPartTime);
  const totalDeficit = fullTimeRows
    .filter((r) => r.isBehind)
    .reduce((sum, r) => sum + r.totalDiff, 0);
  const totalSurplus = fullTimeRows
    .filter((r) => r.isAhead)
    .reduce((sum, r) => sum + Math.abs(r.totalDiff), 0);
  const behindCount = fullTimeRows.filter((r) => r.isBehind).length;
  const aheadCount = fullTimeRows.filter((r) => r.isAhead).length;
  const onTargetCount = fullTimeRows.filter(
    (r) => !r.isBehind && !r.isAhead,
  ).length;

  // ── Analytics ──
  const behindRows = fullTimeRows.filter((r) => r.isBehind);
  const aheadRows = fullTimeRows.filter((r) => r.isAhead);

  const avgDeficitPerWeek =
    behindRows.length > 0
      ? behindRows.reduce((s, r) => s + r.diffPerWeek, 0) / behindRows.length
      : 0;
  const avgSurplusPerWeek =
    aheadRows.length > 0
      ? aheadRows.reduce((s, r) => s + Math.abs(r.diffPerWeek), 0) /
        aheadRows.length
      : 0;
  const avgDeficitTotal =
    behindRows.length > 0
      ? behindRows.reduce((s, r) => s + r.totalDiff, 0) / behindRows.length
      : 0;
  const avgSurplusTotal =
    aheadRows.length > 0
      ? aheadRows.reduce((s, r) => s + Math.abs(r.totalDiff), 0) /
        aheadRows.length
      : 0;
  const avgPaceNeeded =
    fullTimeRows.length > 0
      ? fullTimeRows.reduce((s, r) => s + r.paceNeeded, 0) / fullTimeRows.length
      : 0;
  const avgOriginalPace =
    fullTimeRows.length > 0
      ? fullTimeRows.reduce((s, r) => s + r.requiredPace, 0) /
        fullTimeRows.length
      : 0;
  const avgWeeksRemaining =
    fullTimeRows.length > 0
      ? fullTimeRows.reduce((s, r) => s + r.weeksRemaining, 0) /
        fullTimeRows.length
      : 0;
  // Net across all full-timers (surplus offsets deficit)
  const netTotal = totalSurplus - totalDeficit;

  // Distribution buckets for the bar chart
  const buckets = [
    { label: "< −20", min: -Infinity, max: -20 },
    { label: "−20 to −10", min: -20, max: -10 },
    { label: "−10 to 0", min: -10, max: -0.01 },
    { label: "On target", min: -0.01, max: 0.01 },
    { label: "0 to 10", min: 0.01, max: 10 },
    { label: "10 to 20", min: 10, max: 20 },
    { label: "> 20", min: 20, max: Infinity },
  ];
  const bucketCounts = buckets.map(
    (b) =>
      fullTimeRows.filter((r) => r.totalDiff > b.min && r.totalDiff <= b.max)
        .length,
  );
  const maxBucketCount = Math.max(1, ...bucketCounts);

  const handleDownloadCsv = () => {
    exportDeficitSurplusCsv(
      rows.map((r) => ({
        name: r.profile.name,
        isPartTime: r.isPartTime,
        requiredPace: r.requiredPace,
        paceNeeded: r.paceNeeded,
        diffPerWeek: r.diffPerWeek,
        weeksRemaining: r.weeksRemaining,
        totalDiff: r.totalDiff,
        isBehind: r.isBehind,
        isAhead: r.isAhead,
      })),
      {
        behindCount,
        aheadCount,
        onTargetCount,
        totalDeficit,
        totalSurplus,
        netTotal,
        avgDeficitPerWeek,
        avgSurplusPerWeek,
        avgDeficitTotal,
        avgSurplusTotal,
        avgOriginalPace,
        avgPaceNeeded,
        avgWeeksRemaining,
      },
      latestReportEndDate,
      currentDate,
    );
  };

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
            onClick={handleDownloadCsv}
            disabled={isLoading || rows.length === 0}
          >
            <Download className="h-4 w-4 mr-2" />
            Download CSV
          </Button>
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

      {/* Analytics section */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-primary" />
              Average Deficit & Surplus
            </CardTitle>
            <CardDescription>
              Per-clinician averages among full-time staff
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                Avg deficit / week
              </span>
              <span className="text-sm font-bold text-red-600">
                {avgDeficitPerWeek.toFixed(1)} visits
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                Avg surplus / week
              </span>
              <span className="text-sm font-bold text-green-600">
                {avgSurplusPerWeek.toFixed(1)} visits
              </span>
            </div>
            <div className="border-t pt-3 flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                Avg total deficit
              </span>
              <span className="text-sm font-bold text-red-600">
                {avgDeficitTotal.toFixed(1)} visits
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                Avg total surplus
              </span>
              <span className="text-sm font-bold text-green-600">
                {avgSurplusTotal.toFixed(1)} visits
              </span>
            </div>
            <div className="border-t pt-3 flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                Net (surplus − deficit)
              </span>
              <span
                className={`text-sm font-bold ${netTotal >= 0 ? "text-green-600" : "text-red-600"}`}
              >
                {netTotal >= 0 ? "+" : ""}
                {netTotal.toFixed(1)} visits
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Gauge className="h-4 w-4 text-primary" />
              Pace Averages
            </CardTitle>
            <CardDescription>How the roster is pacing overall</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                Avg original pace
              </span>
              <span className="text-sm font-bold">
                {avgOriginalPace.toFixed(1)} /wk
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                Avg pace needed
              </span>
              <span
                className={`text-sm font-bold ${avgPaceNeeded > avgOriginalPace ? "text-red-600" : "text-green-600"}`}
              >
                {avgPaceNeeded.toFixed(1)} /wk
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                Avg weeks remaining
              </span>
              <span className="text-sm font-bold">
                {avgWeeksRemaining.toFixed(1)} wks
              </span>
            </div>
            <div className="border-t pt-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm text-muted-foreground">
                  Roster pace gap
                </span>
                <span
                  className={`text-sm font-bold ${avgPaceNeeded > avgOriginalPace ? "text-red-600" : "text-green-600"}`}
                >
                  {avgPaceNeeded - avgOriginalPace >= 0 ? "+" : ""}
                  {(avgPaceNeeded - avgOriginalPace).toFixed(1)} /wk
                </span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className={`h-full rounded-full ${avgPaceNeeded > avgOriginalPace ? "bg-red-500" : "bg-green-500"}`}
                  style={{
                    width: `${Math.min(100, Math.abs(avgPaceNeeded - avgOriginalPace) * 10)}%`,
                  }}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Target className="h-4 w-4 text-primary" />
              Distribution
            </CardTitle>
            <CardDescription>
              Clinicians grouped by total deficit/surplus (visits)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-end justify-between gap-1.5 h-32">
              {buckets.map((b, i) => {
                const count = bucketCounts[i];
                const isDeficit = b.max <= 0;
                const isOnTarget = b.label === "On target";
                const color = isOnTarget
                  ? "bg-primary"
                  : isDeficit
                    ? "bg-red-500"
                    : "bg-green-500";
                return (
                  <div
                    key={b.label}
                    className="flex flex-col items-center gap-1 flex-1"
                  >
                    <span className="text-xs font-semibold text-muted-foreground">
                      {count > 0 ? count : ""}
                    </span>
                    <div
                      className={`w-full rounded-t ${color} transition-all`}
                      style={{
                        height: `${(count / maxBucketCount) * 100}%`,
                        minHeight: count > 0 ? "4px" : "0",
                        opacity: count > 0 ? 1 : 0.15,
                      }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between gap-1.5 mt-2">
              {buckets.map((b) => (
                <span
                  key={b.label}
                  className="text-[10px] text-muted-foreground text-center flex-1 leading-tight"
                >
                  {b.label}
                </span>
              ))}
            </div>
            <div className="flex items-center gap-4 mt-3 pt-3 border-t">
              <span className="text-xs text-muted-foreground">
                Behind:{" "}
                <span className="font-bold text-red-600">{behindCount}</span>
              </span>
              <span className="text-xs text-muted-foreground">
                On target:{" "}
                <span className="font-bold text-primary">{onTargetCount}</span>
              </span>
              <span className="text-xs text-muted-foreground">
                Ahead:{" "}
                <span className="font-bold text-green-600">{aheadCount}</span>
              </span>
            </div>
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
                  <TableHead>Visual</TableHead>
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
                        "—"
                      ) : (
                        <div className="flex items-center gap-2 min-w-[120px]">
                          <div className="relative flex-1 h-2 rounded-full bg-muted overflow-hidden">
                            <div
                              className={`absolute top-0 bottom-0 rounded-full ${r.isBehind ? "bg-red-500 left-1/2" : "bg-green-500 right-1/2"}`}
                              style={{
                                width: `${Math.min(50, (Math.abs(r.totalDiff) / Math.max(1, Math.max(totalDeficit, totalSurplus))) * 50)}%`,
                              }}
                            />
                          </div>
                          <span
                            className={`text-xs font-medium ${r.isBehind ? "text-red-600" : r.isAhead ? "text-green-600" : "text-muted-foreground"}`}
                          >
                            {r.totalDiff >= 0 ? "+" : ""}
                            {r.totalDiff.toFixed(0)}
                          </span>
                        </div>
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
