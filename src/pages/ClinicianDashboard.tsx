// Cache-bust: v23 — extracted StatusPaceCard + embedded calendar
import { useUser } from "@/lib/userContext";
import { useState, useEffect } from "react";
import {
  ClinicianProfile,
  MonthlyVisitLog,
  getClinicianStats,
  getCurrentFiscalYearBounds,
  loadSettingsAsync,
  loadCliniciansAsync,
  loadLogsAsync,
  saveClinicianAsync,
  GlobalSettings,
  defaultSettings,
  ShortVisitMonthly,
  ShortVisitDetail,
  loadShortVisitsAsync,
  loadImportsAsync,
} from "@/lib/calculations";
import { computeLatestReportEndDate as getLatestReportEndDate } from "@/lib/reportEndDate";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { format, format as dateFnsFormat } from "date-fns";
import {
  CalendarDays,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  ArrowLeft,
  Printer,
  Download,
} from "lucide-react";
import { useParams, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

import { computeYearEndCarryover } from "@/lib/yearSettings";
import { AsOfDate } from "@/components/AsOfDate";
import { ClinicianCalendarCard } from "@/components/ClinicianCalendarCard";
import { StatusPaceCard } from "@/components/StatusPaceCard";
import {
  evaluateTimeOffRequest,
  TimeOffContext,
} from "@/lib/timeOffCalculator";
import { entryTimeOffHours, TimeOffDateEntry } from "@/lib/timeOffTypes";
import { getPtoWeeksRemaining } from "@/lib/ptoWeeks";
import { BalanceBanner } from "@/components/BalanceBanner";
import { TimeOffAdminSection } from "@/components/TimeOffAdminSection";
import { PrintableScorecard } from "@/components/PrintableScorecard";

export default function ClinicianDashboard() {
  const { role, userEmail, loginAsClinicianId } = useUser();
  const { id } = useParams();
  const isPreviewing = !!loginAsClinicianId && role === "Admin";
  const effectiveRole = isPreviewing ? ("Clinician" as const) : role;
  const currentDate = new Date();
  const fyBounds = getCurrentFiscalYearBounds(currentDate);
  const [settings, setSettings] = useState<GlobalSettings>(defaultSettings);
  const [clinicians, setClinicians] = useState<ClinicianProfile[]>([]);
  const [logs, setLogs] = useState<MonthlyVisitLog[]>([]);
  const [shortVisits, setShortVisits] = useState<ShortVisitMonthly[]>([]);
  const [reportEndDate, setReportEndDate] = useState<Date | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Data load timeout")), 15000),
      );
      const isFullPageLoad = false;
      try {
        const [s, c, sv, imp] = await Promise.race([
          Promise.all([
            loadSettingsAsync(isFullPageLoad).catch(() => null as any),
            loadCliniciansAsync(isFullPageLoad).catch(() => [] as any[]),
            loadShortVisitsAsync(isFullPageLoad).catch(() => [] as any[]),
            loadImportsAsync(isFullPageLoad).catch(() => [] as any[]),
          ]),
          timeoutPromise,
        ]);
        if (s) setSettings(s);
        setClinicians(c);
        setShortVisits(sv);
        setReportEndDate(getLatestReportEndDate(imp));
        const l = await Promise.race([
          loadLogsAsync(isFullPageLoad).catch(() => [] as any[]),
          timeoutPromise,
        ]);
        setLogs(l);
      } catch (e) {
        console.error("Data loading timed out or failed", e);
      }
      setIsLoading(false);
    }
    loadData();
  }, []);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-sm font-medium text-muted-foreground">
            Loading your scorecard...
          </p>
        </div>
      </div>
    );
  }

  const normalizeName = (n: string) =>
    n
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");

  let profile = id
    ? clinicians.find((c) => c.id === id)
    : loginAsClinicianId
      ? clinicians.find((c) => c.id === loginAsClinicianId)
      : userEmail
        ? clinicians.find(
            (c) => c.email?.toLowerCase() === userEmail.toLowerCase(),
          )
        : null;

  const lookupId = id || loginAsClinicianId;
  if (!profile && lookupId) {
    try {
      const savedCl = localStorage.getItem("cacts_clinicians");
      if (savedCl) {
        const localCl = JSON.parse(savedCl);
        const oldCl = localCl.find((c: any) => c.id === lookupId);
        if (oldCl) {
          const normOldName = normalizeName(oldCl.name);
          profile = clinicians.find(
            (c) => normalizeName(c.name) === normOldName,
          );
        }
      }
    } catch (e) {
      console.error("Profile fallback lookup failed", e);
    }
  }

  const clinicianLogs = profile
    ? logs.filter((l) => {
        if (l.clinicianId === profile.id) return true;
        if (
          l.clinicianName &&
          normalizeName(l.clinicianName) === normalizeName(profile.name)
        )
          return true;
        const logClinician = clinicians.find((c) => c.id === l.clinicianId);
        return (
          logClinician &&
          normalizeName(logClinician.name) === normalizeName(profile.name)
        );
      })
    : [];

  const safeSettings = {
    ...settings,
    officeWorkDays: settings.officeWorkDays || defaultSettings.officeWorkDays,
    holidays: settings.holidays || [],
  };

  const stats = profile
    ? getClinicianStats(
        profile,
        clinicianLogs,
        currentDate,
        safeSettings,
        reportEndDate,
      )
    : null;
  const carryover =
    profile && stats && profile.employmentType !== "Part-Time"
      ? computeYearEndCarryover(
          profile,
          clinicianLogs,
          safeSettings,
          currentDate.getFullYear(),
        ).carryover_hours
      : 0;

  if (!profile || !stats) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center space-y-2">
          <p className="text-muted-foreground font-medium">
            No clinician profile found for your account.
          </p>
          <p className="text-sm text-muted-foreground">
            {userEmail ? `Logged in as: ${userEmail}` : ""}
          </p>
          <p className="text-sm text-muted-foreground">
            Please contact an administrator to ensure your email address is
            added to your clinician profile.
          </p>
        </div>
      </div>
    );
  }

  const progressPercentage =
    stats.proratedReq > 0
      ? Math.min(100, Math.round((stats.totalEarned / stats.proratedReq) * 100))
      : 0;

  const isPartTime = profile.employmentType === "Part-Time";

  // PTO balance context — mirrors useClinicianData so an admin viewing a
  // specific clinician (/clinician/:id) can see their PTO balance cards.
  const daysPerWeekWorked = (() => {
    const wd = profile?.workingDays || {};
    const count = Object.values(wd).filter(Boolean).length;
    return count > 0 ? count : 5;
  })();

  const timeOffHoursTaken = (() => {
    if (!profile || !stats) return 0;
    const requiredPace = (stats.effectiveReq || 1014) / 48;
    const hoursPerDay = requiredPace / daysPerWeekWorked;
    const taken = (profile.timeOffTaken || []) as TimeOffDateEntry[];
    return (
      Math.round(
        taken.reduce((sum, t) => sum + entryTimeOffHours(t, hoursPerDay), 0) *
          10,
      ) / 10
    );
  })();

  const timeOffContext: TimeOffContext | null =
    profile && stats
      ? {
          clinician_name: profile.name,
          hire_date:
            profile.hireDate && !isNaN(profile.hireDate.getTime())
              ? format(profile.hireDate, "yyyy-MM-dd")
              : format(new Date("2000-01-01"), "yyyy-MM-dd"),
          today_date: format(currentDate, "yyyy-MM-dd"),
          visits_completed: stats.totalEarned,
          hours_worked_ytd: stats.totalEarnedFullFY ?? stats.totalEarned,
          plawa_hours_used: ((profile.timeOffTaken || []) as TimeOffDateEntry[])
            .filter((t) => t.source === "PLAWA")
            .reduce(
              (sum, t) =>
                sum + (t.slots != null ? t.slots : t.type === "half" ? 4 : 8),
              0,
            ),
          employer_pto_days_used: (
            (profile.timeOffTaken || []) as TimeOffDateEntry[]
          )
            .filter((t) => t.source === "Employer PTO")
            .reduce(
              (sum, t) =>
                sum +
                (t.slots != null ? t.slots / 8 : t.type === "half" ? 0.5 : 1),
              0,
            ),
          weeks_remaining: getPtoWeeksRemaining(
            currentDate,
            profile,
            reportEndDate,
          ),
          weeks_off_already_planned: 0,
          annual_visit_target: stats.effectiveReq,
          pace_needed: stats.visitsPerWeekNeeded ?? 0,
          carryover_hours: carryover,
          days_per_week_worked: daysPerWeekWorked,
          time_off_hours_taken: timeOffHoursTaken,
        }
      : null;

  const previewResult = timeOffContext
    ? evaluateTimeOffRequest(timeOffContext, {
        requested_hours: 0,
        request_reason: null,
      })
    : null;

  const balancePercent = previewResult
    ? Math.max(
        0,
        Math.min(100, ((previewResult.available_balance + 40) / 160) * 100),
      )
    : 0;

  const handleSaveTimeOffTaken = async (entries: any[]) => {
    if (!profile) return;
    const updated = { ...profile, timeOffTaken: entries };
    await saveClinicianAsync(updated);
    setClinicians((prev) =>
      prev.map((c) => (c.id === profile.id ? updated : c)),
    );
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      {/* Branded printable scorecard — visible only when printing / saving as PDF */}
      <div className="printable-scorecard-wrap">
        <PrintableScorecard
          profile={profile}
          stats={stats}
          isPartTime={isPartTime}
          clinicianLogs={clinicianLogs}
          fyBounds={fyBounds}
          reportEndDate={reportEndDate}
          currentDate={currentDate}
          progressPercentage={progressPercentage}
          carryover={carryover}
          availableBalance={
            previewResult && !isPartTime
              ? previewResult.available_balance
              : null
          }
          timeOffHoursTaken={timeOffHoursTaken}
          settings={safeSettings}
        />
      </div>

      <div className="space-y-6 p-6 max-w-7xl mx-auto screen-scorecard">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 no-print">
          {id && effectiveRole === "Admin" && (
            <Button variant="ghost" size="sm" asChild className="-ml-4">
              <Link to="/admin">
                <ArrowLeft className="h-4 w-4 mr-2" /> Back to Admin Dashboard
              </Link>
            </Button>
          )}
          {isPreviewing && (
            <Button variant="ghost" size="sm" asChild className="-ml-4">
              <Link to="/admin?tab=roster">
                <ArrowLeft className="h-4 w-4 mr-2" /> Exit Preview
              </Link>
            </Button>
          )}
          <div className="flex gap-2 ml-auto">
            <Button variant="outline" size="sm" onClick={handlePrint}>
              <Printer className="h-4 w-4 mr-2" /> Print
            </Button>
            <Button variant="outline" size="sm" onClick={handlePrint}>
              <Download className="h-4 w-4 mr-2" /> Save as PDF
            </Button>
          </div>
        </div>

        {/* Print-only header */}
        <div className="hidden print:block mb-4">
          <h1 className="text-2xl font-bold">{profile.name}</h1>
          <p className="text-sm text-gray-600">
            Hire Date:{" "}
            {profile.hireDate && !isNaN(profile.hireDate.getTime())
              ? format(profile.hireDate, "MMMM d, yyyy")
              : "N/A"}{" "}
            • {fyBounds.name} • Generated: {format(currentDate, "MM/dd/yyyy")}
          </p>
        </div>

        {/* Header section */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 border-b pb-6 no-print">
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
            <AsOfDate reportEndDate={reportEndDate} currentDate={currentDate} />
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
                    : Math.max(
                        0,
                        (stats.proratedReq ?? 0) -
                          (stats.totalEarnedFullFY ?? 0),
                      )}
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
                {getPtoWeeksRemaining(
                  currentDate,
                  profile,
                  reportEndDate,
                ).toFixed(1)}
              </div>
              <p className="text-xs text-muted-foreground">
                {reportEndDate
                  ? `As of ${format(reportEndDate, "MMM d")}`
                  : "Until Nov 30"}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Status + Pace (merged) and Calendar (relocated, smaller) */}
        <div className="grid gap-4 md:grid-cols-2">
          <StatusPaceCard
            profile={profile}
            stats={stats}
            isPartTime={isPartTime}
            clinicianLogs={clinicianLogs}
            fyBounds={fyBounds}
            reportEndDate={reportEndDate}
            settings={safeSettings}
            currentDate={currentDate}
          />
          <Card>
            <CardHeader>
              <CardTitle>CACTS Calendar</CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              <ClinicianCalendarCard
                settings={safeSettings}
                profile={profile}
                isAdmin={effectiveRole === "Admin"}
                currentUser={userEmail || undefined}
                embedded
              />
            </CardContent>
          </Card>
        </div>

        {/* PTO Balance — shown when an admin views a specific clinician */}
        {id && !isPartTime && previewResult && timeOffContext && (
          <div className="space-y-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight">PTO Balance</h2>
              <p className="text-muted-foreground text-sm mt-1">
                Blended PTO balance — carryover, accrued clinical hours, pace
                impact, time off taken, and available balance.
              </p>
            </div>
            <BalanceBanner
              previewResult={previewResult}
              context={timeOffContext}
              timeOffTakenCount={(profile.timeOffTaken || []).length}
              balancePercent={balancePercent}
            />
            {effectiveRole === "Admin" && (
              <TimeOffAdminSection
                timeOffTaken={
                  (profile.timeOffTaken || []) as TimeOffDateEntry[]
                }
                onSaveTimeOffTaken={handleSaveTimeOffTaken}
                daySchedule={profile.daySchedule}
                showAdminAdd
              />
            )}
          </div>
        )}
      </div>
    </>
  );
}
