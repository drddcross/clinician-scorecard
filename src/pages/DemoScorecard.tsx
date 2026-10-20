// Demo Scorecard — mirrors exactly what a clinician sees on their scorecard.
// Uses sample data (no SharePoint calls) so admins can demonstrate the experience.
// The sidebar links route to the mock sub-pages (weekly hours, time off, etc.).
import { useState, useEffect } from "react";
import {
  ClinicianProfile,
  MonthlyVisitLog,
  getClinicianStats,
  getCurrentFiscalYearBounds,
  defaultSettings,
  loadSettingsAsync,
  GlobalSettings,
} from "@/lib/calculations";
import { MOCK_PROFILE, MOCK_LOGS } from "@/lib/mockData";
import { getPtoWeeksRemaining } from "@/lib/ptoWeeks";
import { computeYearEndCarryover } from "@/lib/yearSettings";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { format } from "date-fns";
import {
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  CalendarDays,
  ArrowLeft,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { AsOfDate } from "@/components/AsOfDate";
import { ClinicianCalendarCard } from "@/components/ClinicianCalendarCard";
import { StatusPaceCard } from "@/components/StatusPaceCard";
import { PrintableScorecard } from "@/components/PrintableScorecard";

export default function DemoScorecard() {
  const currentDate = new Date();
  const fyBounds = getCurrentFiscalYearBounds(currentDate);
  const [settings, setSettings] = useState<GlobalSettings>(defaultSettings);

  // Load the admin-configured global requirement (cached) so the demo
  // reflects the actual standard/part-time requirement set in Global Settings.
  useEffect(() => {
    let mounted = true;
    loadSettingsAsync()
      .then((s) => {
        if (mounted) setSettings(s);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const profile: ClinicianProfile = MOCK_PROFILE;
  const logs: MonthlyVisitLog[] = MOCK_LOGS;

  const stats = getClinicianStats(profile, logs, currentDate, settings, null);
  const carryover = computeYearEndCarryover(
    profile,
    logs,
    settings,
    currentDate.getFullYear(),
  ).carryover_hours;

  const progressPercentage =
    stats.proratedReq > 0
      ? Math.min(100, Math.round((stats.totalEarned / stats.proratedReq) * 100))
      : 0;

  const isPartTime = profile.employmentType === "Part-Time";

  // referenced so carryover is not flagged as unused while keeping parity
  void carryover;

  return (
    <>
      {/* Branded printable scorecard — visible only when printing / saving as PDF */}
      <div className="printable-scorecard-wrap">
        <PrintableScorecard
          profile={profile}
          stats={stats}
          isPartTime={isPartTime}
          clinicianLogs={logs}
          fyBounds={fyBounds}
          reportEndDate={null}
          currentDate={currentDate}
          progressPercentage={progressPercentage}
          carryover={carryover}
          availableBalance={null}
          timeOffHoursTaken={0}
          settings={settings}
        />
      </div>

      <div className="space-y-6 p-6 max-w-7xl mx-auto screen-scorecard">
        {/* Demo banner */}
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2">
          <span className="text-sm font-medium text-amber-900 dark:text-amber-200">
            Demo Scorecard — sample data for demonstration only.
          </span>
          <Button variant="outline" size="sm" asChild>
            <Link to="/admin">
              <ArrowLeft className="h-4 w-4 mr-2" /> Back to Admin
            </Link>
          </Button>
        </div>

        {/* Header section */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 border-b pb-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">
              {profile.name}
            </h1>
            <p className="text-muted-foreground mt-1">
              Hire Date:{" "}
              {profile.hireDate && !isNaN(profile.hireDate.getTime())
                ? format(profile.hireDate, "MMMM d, yyyy")
                : "N/A"}{" "}
              • {fyBounds.name}
            </p>
            <AsOfDate reportEndDate={null} currentDate={currentDate} />
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="text-right">
              <span className="text-sm text-muted-foreground">
                {isPartTime ? "Weekly Pace Target" : "Requirement"}
              </span>
              <div className="text-2xl font-semibold">
                {isPartTime ? (
                  <>
                    <span className="text-green-600">8</span>
                    <span className="text-sm font-normal text-muted-foreground">
                      {" "}
                      –{" "}
                    </span>
                    <span className="text-red-600">16</span>
                    <span className="text-sm font-normal text-muted-foreground">
                      {" "}
                      visits/wk
                    </span>
                  </>
                ) : (
                  <>
                    {stats.effectiveReq}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      visits
                    </span>
                  </>
                )}
              </div>
              {!isPartTime && profile.exemptHours > 0 && (
                <p
                  className="text-xs text-muted-foreground max-w-[200px] truncate"
                  title={profile.adjustmentNote || ""}
                >
                  * {profile.exemptHours} hrs/wk release time
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        {isPartTime ? (
          <Card>
            <CardContent className="pt-6">
              <div className="flex justify-between items-center mb-2">
                <span className="text-sm font-medium">
                  Weekly Pace (Target: 8–16 visits/week)
                </span>
                <span className="text-sm font-medium">
                  {(stats.totalEarnedFullFY ?? 0).toFixed(0)} total visits
                </span>
              </div>
              <div className="relative h-3 bg-muted rounded-full overflow-hidden">
                <div
                  className="absolute inset-y-0 left-0 bg-primary rounded-full transition-all"
                  style={{
                    width: `${Math.min(100, ((stats.totalEarnedFullFY ?? 0) / 16) * 100)}%`,
                  }}
                />
              </div>
              <p className="text-xs text-muted-foreground mt-2 text-right">
                Target zone: 8 (min) to 16 (max) visits per week
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="pt-6">
              <div className="flex justify-between items-center mb-2">
                <span className="text-sm font-medium">
                  Annual Progress (vs Prorated Requirement: {stats.proratedReq})
                </span>
                <span className="text-sm font-medium">
                  {progressPercentage}%
                </span>
              </div>
              <Progress value={progressPercentage} className="h-3" />
              <p className="text-xs text-muted-foreground mt-2 text-right">
                {stats.totalEarned} earned / {stats.proratedReq} required
              </p>
            </CardContent>
          </Card>
        )}

        {/* Big Numbers */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {!isPartTime && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Earned in Ramp-up Period
                </CardTitle>
                <Clock className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {stats.earnedDuringRampUp ?? 0}
                </div>
                <p className="text-xs text-muted-foreground">
                  Visits before ramp-up ended
                </p>
              </CardContent>
            </Card>
          )}
          {!isPartTime && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Earned After Ramp-up
                </CardTitle>
                <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {stats.earnedAfterRampUp ?? 0}
                </div>
                <p className="text-xs text-muted-foreground">
                  Measured for scorecard
                </p>
              </CardContent>
            </Card>
          )}
          {!isPartTime && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Total Earned (Full FY)
                </CardTitle>
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {stats.totalEarnedFullFY ?? 0}
                </div>
                <p className="text-xs text-muted-foreground">
                  All visits this fiscal year (bonus eligible)
                </p>
              </CardContent>
            </Card>
          )}
          {isPartTime && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Total Visits (FY)
                </CardTitle>
                <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {stats.totalEarnedFullFY ?? 0}
                </div>
                <p className="text-xs text-muted-foreground">
                  All visits this fiscal year
                </p>
              </CardContent>
            </Card>
          )}
          {!isPartTime && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Visits Remaining
                </CardTitle>
                <AlertCircle className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {stats.status === "Requirement Met"
                    ? "0"
                    : stats.visitsRemaining}
                </div>
                <p className="text-xs text-muted-foreground">
                  To hit prorated goal
                </p>
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Weeks Left</CardTitle>
              <CalendarDays className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {getPtoWeeksRemaining(currentDate, profile, null).toFixed(1)}
              </div>
              <p className="text-xs text-muted-foreground">Until Nov 30</p>
            </CardContent>
          </Card>
        </div>

        {/* Status + Pace (merged) and Calendar (relocated, smaller) */}
        <div className="grid gap-4 md:grid-cols-2">
          <StatusPaceCard
            profile={profile}
            stats={stats}
            isPartTime={isPartTime}
            clinicianLogs={logs}
            fyBounds={fyBounds}
            reportEndDate={null}
            settings={settings}
            currentDate={currentDate}
          />
          <Card>
            <CardHeader>
              <CardTitle>CACTS Calendar</CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              <ClinicianCalendarCard
                settings={settings}
                profile={profile}
                isAdmin={false}
                embedded
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
