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

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6 p-6 max-w-7xl mx-auto">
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
          <h1 className="text-3xl font-bold tracking-tight">{profile.name}</h1>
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
              <span className="text-sm font-medium">{progressPercentage}%</span>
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
              {(stats.weeksRemaining || 0).toFixed(1)}
            </div>
            <p className="text-xs text-muted-foreground">
              {reportEndDate
                ? `As of ${format(reportEndDate, "MMM d")}`
                : "Until Dec 31"}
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
          standardRequirement={safeSettings.standardRequirement}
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
    </div>
  );
}
