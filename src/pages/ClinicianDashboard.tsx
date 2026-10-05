// Cache-bust: v22 — carryover wired into time-off context
import { useUser } from "@/lib/userContext";
import { useState, useEffect, Fragment } from "react";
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
  saveManualShortVisitDetail,
  deleteManualShortVisitDetail,
  TimeOffRequest,
  loadTimeOffRequestsAsync,
  saveTimeOffRequestAsync,
  loadImportsAsync,
} from "@/lib/calculations";
import { computeLatestReportEndDate as getLatestReportEndDate } from "@/lib/reportEndDate";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { format, format as dateFnsFormat } from "date-fns";
import {
  CalendarDays,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  ArrowLeft,
  UserMinus,
  CalendarCheck,
  Printer,
  Download,
  Plus,
  ChevronDown,
  ChevronRight,
  Trash2,
} from "lucide-react";
import { useParams, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { TimeOffAssistant } from "@/components/TimeOffAssistant";
import { TimeOffContext } from "@/lib/timeOffCalculator";
import { computeYearEndCarryover } from "@/lib/yearSettings";
import { AsOfDate } from "@/components/AsOfDate";
import { ClinicianCalendarCard } from "@/components/ClinicianCalendarCard";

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

export default function ClinicianDashboard() {
  const { role, userEmail, loginAsClinicianId } = useUser();
  const { id } = useParams();
  // When an admin previews a clinician's view, treat them as a clinician
  const isPreviewing = !!loginAsClinicianId && role === "Admin";
  const effectiveRole = isPreviewing ? ("Clinician" as const) : role;
  const currentDate = new Date(); // Or pass in a specific date for testing
  const fyBounds = getCurrentFiscalYearBounds(currentDate);
  const [settings, setSettings] = useState<GlobalSettings>(defaultSettings);
  const [clinicians, setClinicians] = useState<ClinicianProfile[]>([]);
  const [logs, setLogs] = useState<MonthlyVisitLog[]>([]);
  const [shortVisits, setShortVisits] = useState<ShortVisitMonthly[]>([]);
  const [reportEndDate, setReportEndDate] = useState<Date | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());
  const [showShortVisitDialog, setShowShortVisitDialog] = useState(false);
  const [editingMonth, setEditingMonth] = useState<{
    month: number;
    year: number;
  } | null>(null);
  const [newShortVisit, setNewShortVisit] = useState<Partial<ShortVisitDetail>>(
    {
      clientIdentifier: "",
      date: "",
      duration: "30 minutes",
    },
  );

  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      // Wrap ALL data loading in a single timeout — if SharePoint is slow,
      // we still render the page with whatever data we have after 15 seconds.
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Data load timeout")), 15000),
      );
      // Use cached data on in-app navigation for speed. A true full page
      // reload clears the in-memory cache automatically, so fresh data is
      // fetched from SharePoint regardless of this flag.
      const isFullPageLoad = false;
      try {
        // Load settings, clinicians, and short visits in PARALLEL.
        // Logs must wait for clinicians (ID remapping depends on the clinicians cache).
        const [s, c, sv, imp] = await Promise.race([
          Promise.all([
            loadSettingsAsync(isFullPageLoad).catch((e) => {
              console.error(e);
              return null as any;
            }),
            loadCliniciansAsync(isFullPageLoad).catch((e) => {
              console.error(e);
              return [] as any[];
            }),
            loadShortVisitsAsync(isFullPageLoad).catch((e) => {
              console.error(e);
              return [] as any[];
            }),
            loadImportsAsync(isFullPageLoad).catch((e) => {
              console.error(e);
              return [] as any[];
            }),
          ]),
          timeoutPromise,
        ]);
        if (s) setSettings(s);
        setClinicians(c);
        setShortVisits(sv);
        setReportEndDate(getLatestReportEndDate(imp));
        // NOW load logs — clinicians cache is populated so log IDs get remapped
        const l = await Promise.race([
          loadLogsAsync(isFullPageLoad).catch((e) => {
            console.error(e);
            return [] as any[];
          }),
          timeoutPromise,
        ]);
        setLogs(l);
      } catch (e) {
        console.error(
          "Data loading timed out or failed, rendering with partial data",
          e,
        );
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

  // Admins viewing a specific clinician via /clinician/:id
  // Admins previewing a clinician's view via loginAsClinicianId
  // Clinicians see their own profile matched by email
  let profile = id
    ? clinicians.find((c) => c.id === id)
    : loginAsClinicianId
      ? clinicians.find((c) => c.id === loginAsClinicianId)
      : userEmail
        ? clinicians.find(
            (c) => c.email?.toLowerCase() === userEmail.toLowerCase(),
          )
        : null;

  // FALLBACK: If the profile wasn't found by ID, it may be because
  // loadCliniciansAsync remapped a local_ ID to a SharePoint GUID.
  // Look up the old clinician in localStorage by the local_ ID, get the name,
  // then find the clinician by name in the loaded list.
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

  // Match logs by clinician ID, with fallback to name-based matching
  // This handles cases where logs were saved with a local_ ID but the clinician
  // later got a SharePoint ID (or vice versa)
  const clinicianLogs = profile
    ? logs.filter((l) => {
        // Primary match: by clinician ID
        if (l.clinicianId === profile.id) return true;
        // Fallback 1: by stored clinician name on the log
        if (
          l.clinicianName &&
          normalizeName(l.clinicianName) === normalizeName(profile.name)
        )
          return true;
        // Fallback 2: look up the clinician by the log's clinicianId and compare names
        const logClinician = clinicians.find((c) => c.id === l.clinicianId);
        return (
          logClinician &&
          normalizeName(logClinician.name) === normalizeName(profile.name)
        );
      })
    : [];

  // Match short visits by clinician name (normalized)
  const normalizeForMatch = (n: string) =>
    n
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
  const clinicianShortVisits = profile
    ? shortVisits.filter(
        (sv) =>
          normalizeForMatch(sv.clinicianName) ===
          normalizeForMatch(profile.name),
      )
    : [];

  // Helper: get aggregated short visit data for a given month/year
  const getShortVisitsForMonth = (
    month: number,
    year: number,
  ): ShortVisitMonthly | null => {
    return (
      clinicianShortVisits.find(
        (sv) => sv.month === month && sv.year === year,
      ) || null
    );
  };

  const toggleMonth = (key: string) => {
    setExpandedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleAddShortVisit = async () => {
    if (
      !profile ||
      !editingMonth ||
      !newShortVisit.clientIdentifier ||
      !newShortVisit.date
    )
      return;
    const dateStr = newShortVisit.date;
    const date = new Date(dateStr);
    const detail: ShortVisitDetail = {
      id: "manual_" + Math.random().toString(36).substr(2, 9),
      clinicianName: profile.name,
      clientIdentifier: newShortVisit.clientIdentifier,
      date: dateStr,
      duration:
        (newShortVisit.duration as "30 minutes" | "45 minutes") || "30 minutes",
      month: editingMonth.month,
      year: editingMonth.year,
      source: "manual",
    };
    await saveManualShortVisitDetail(detail);
    // Reload short visits
    const sv = await loadShortVisitsAsync(true);
    setShortVisits(sv);
    setShowShortVisitDialog(false);
    setNewShortVisit({
      clientIdentifier: "",
      date: "",
      duration: "30 minutes",
    });
    const { toast } = await import("sonner");
    toast.success("Short visit added", {
      description: `${detail.clientIdentifier} — ${detail.duration} on ${dateFnsFormat(date, "MMM d, yyyy")}`,
    });
  };

  const handleDeleteShortVisit = async (detail: ShortVisitDetail) => {
    if (detail.source === "weekly-wrapup") return; // Can't delete wrap-up entries
    await deleteManualShortVisitDetail(detail.id);
    const sv = await loadShortVisitsAsync(true);
    setShortVisits(sv);
    const { toast } = await import("sonner");
    toast.success("Short visit removed");
  };

  // Defensive: ensure settings.officeWorkDays is never null (would crash render)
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

  const getStatusBadge = () => {
    const displayStatus =
      isPartTime && stats.status === "Onboarding" ? "On Pace" : stats.status;
    switch (displayStatus) {
      case "On Pace":
        return (
          <Badge className="bg-green-500 hover:bg-green-600 text-white">
            <TrendingUp className="w-3 h-3 mr-1" /> On Pace
          </Badge>
        );
      case "Off-Pace":
        return (
          <Badge variant="destructive">
            <AlertCircle className="w-3 h-3 mr-1" /> Off-Pace
          </Badge>
        );
      case "Behind":
        return (
          <Badge variant="destructive">
            <AlertCircle className="w-3 h-3 mr-1" /> Behind Pace
          </Badge>
        );
      case "Requirement Met":
        return (
          <Badge className="bg-blue-500 hover:bg-blue-600 text-white">
            <CheckCircle2 className="w-3 h-3 mr-1" /> Requirement Met
          </Badge>
        );
      case "Onboarding":
        return (
          <Badge variant="secondary">
            <Clock className="w-3 h-3 mr-1" /> Onboarding
            {stats.onboardingEndDate &&
            !isNaN(stats.onboardingEndDate.getTime())
              ? ` (until ${format(stats.onboardingEndDate, "MMM d, yyyy")})`
              : ""}
          </Badge>
        );
      case "Inactive":
        return (
          <Badge variant="outline" className="text-muted-foreground">
            <UserMinus className="w-3 h-3 mr-1" /> Inactive
          </Badge>
        );
    }
  };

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

      {/* Progress Bar — Part-timers show weekly pace, full-timers show annual */}
      {isPartTime ? (
        <Card>
          <CardContent className="pt-6">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-medium">
                Weekly Pace (Target: 8–16 visits/week)
              </span>
              <span className="text-sm font-medium">
                {(() => {
                  const { startDate } = fyBounds;
                  const startMonth = startDate.getMonth();
                  const startYear = startDate.getFullYear();
                  let totalVisits = 0;
                  let monthsWorked = 0;
                  for (const log of clinicianLogs) {
                    const isAfterStart =
                      log.year > startYear ||
                      (log.year === startYear && log.month >= startMonth);
                    if (isAfterStart) {
                      totalVisits += log.show;
                      monthsWorked++;
                    }
                  }
                  const weeksElapsed = Math.max(1, monthsWorked * 4.33);
                  return (totalVisits / weeksElapsed).toFixed(1);
                })()}{" "}
                avg/wk
              </span>
            </div>
            <div className="relative h-3 bg-muted rounded-full overflow-hidden">
              <div
                className="absolute inset-y-0 left-[66%] w-[34%] bg-green-500/20"
                title="Target zone"
              />
              <div
                className="absolute inset-y-0 left-0 bg-primary rounded-full transition-all"
                style={{
                  width: `${Math.min(
                    100,
                    (parseFloat(
                      (() => {
                        const { startDate } = fyBounds;
                        const startMonth = startDate.getMonth();
                        const startYear = startDate.getFullYear();
                        let totalVisits = 0;
                        let monthsWorked = 0;
                        for (const log of clinicianLogs) {
                          const isAfterStart =
                            log.year > startYear ||
                            (log.year === startYear && log.month >= startMonth);
                          if (isAfterStart) {
                            totalVisits += log.show;
                            monthsWorked++;
                          }
                        }
                        const weeksElapsed = Math.max(1, monthsWorked * 4.33);
                        return (totalVisits / weeksElapsed).toFixed(1);
                      })(),
                    ) /
                      16) *
                      100,
                  )}%`,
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
                Avg Visits / Week
              </CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {(() => {
                  const { startDate } = fyBounds;
                  const startMonth = startDate.getMonth();
                  const startYear = startDate.getFullYear();
                  let totalVisits = 0;
                  let monthsWorked = 0;
                  for (const log of clinicianLogs) {
                    const isAfterStart =
                      log.year > startYear ||
                      (log.year === startYear && log.month >= startMonth);
                    if (isAfterStart) {
                      totalVisits += log.show;
                      monthsWorked++;
                    }
                  }
                  const weeksElapsed = Math.max(1, monthsWorked * 4.33);
                  return (totalVisits / weeksElapsed).toFixed(1);
                })()}
              </div>
              <p className="text-xs text-muted-foreground">
                Target: 8–16 per week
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

      {/* Pace and Status */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Current Status</CardTitle>
            <CardDescription>
              {isPartTime
                ? "Weekly pace tracking (8–16 visits/week)"
                : "Pace tracking against your requirement"}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center justify-center py-6 space-y-4">
            <div className="scale-150">{getStatusBadge()}</div>
            {!isPartTime &&
              stats.status !== "Onboarding" &&
              stats.status !== "Requirement Met" &&
              stats.status !== "Inactive" && (
                <p className="text-sm text-center text-muted-foreground max-w-[250px]">
                  You need to average{" "}
                  {(stats.visitsPerWeekNeeded || 0).toFixed(1)} visits per week
                  to hit your goal.
                </p>
              )}
            {isPartTime && stats.status !== "Onboarding" && (
              <p className="text-sm text-center text-muted-foreground max-w-[250px]">
                {(() => {
                  const { startDate } = fyBounds;
                  const startMonth = startDate.getMonth();
                  const startYear = startDate.getFullYear();
                  let totalVisits = 0;
                  let monthsWorked = 0;
                  for (const log of clinicianLogs) {
                    const isAfterStart =
                      log.year > startYear ||
                      (log.year === startYear && log.month >= startMonth);
                    if (isAfterStart) {
                      totalVisits += log.show;
                      monthsWorked++;
                    }
                  }
                  const weeksElapsed = Math.max(1, monthsWorked * 4.33);
                  const avg = totalVisits / weeksElapsed;
                  if (avg >= 8)
                    return `Averaging ${avg.toFixed(1)} visits/week — meeting the minimum of 8.`;
                  return `Averaging ${avg.toFixed(1)} visits/week — need at least 8/week to be on pace.`;
                })()}
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{isPartTime ? "Weekly Pace" : "Pace Needed"}</CardTitle>
            <CardDescription>
              {isPartTime
                ? "Your average vs target range"
                : "Required velocity for remaining time"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {isPartTime ? (
              <>
                <div className="flex justify-between items-center p-3 bg-muted/50 rounded-lg">
                  <span className="font-medium">Minimum / Week</span>
                  <span className="text-xl font-bold text-green-600">8</span>
                </div>
                <div className="flex justify-between items-center p-3 bg-muted/50 rounded-lg">
                  <span className="font-medium">Maximum / Week</span>
                  <span className="text-xl font-bold text-red-600">16</span>
                </div>
                <div className="flex justify-between items-center p-3 bg-muted/50 rounded-lg">
                  <span className="font-medium">Your Average</span>
                  <span className="text-xl font-bold">
                    {(() => {
                      const { startDate } = fyBounds;
                      const startMonth = startDate.getMonth();
                      const startYear = startDate.getFullYear();
                      let totalVisits = 0;
                      let monthsWorked = 0;
                      for (const log of clinicianLogs) {
                        const isAfterStart =
                          log.year > startYear ||
                          (log.year === startYear && log.month >= startMonth);
                        if (isAfterStart) {
                          totalVisits += log.show;
                          monthsWorked++;
                        }
                      }
                      const weeksElapsed = Math.max(1, monthsWorked * 4.33);
                      return (totalVisits / weeksElapsed).toFixed(1);
                    })()}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="flex justify-between items-center p-3 bg-muted/50 rounded-lg">
                  <span className="font-medium">Visits per Week</span>
                  <span className="text-xl font-bold">
                    {(stats.visitsPerWeekNeeded || 0).toFixed(1)}
                  </span>
                </div>
                <div className="flex justify-between items-center p-3 bg-muted/50 rounded-lg">
                  <span className="font-medium">Visits per Working Day</span>
                  <span className="text-xl font-bold">
                    {(stats.visitsPerWorkingDayNeeded || 0).toFixed(1)}
                  </span>
                </div>
              </>
            )}
            <p className="text-xs text-muted-foreground italic mt-2">
              * Note: Working days calculation automatically excludes configured
              company holidays and days you are not scheduled to work.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Weekly Schedule & Hourly Availability */}
      {profile.daySchedule && Object.keys(profile.daySchedule).length > 0 && (
        <Card id="weekly-availability" className="scroll-mt-24">
          <CardHeader>
            <CardTitle>Weekly Schedule & Hourly Availability</CardTitle>
            <CardDescription>
              Hour-by-hour designation for each working day (9 AM – 8 PM)
            </CardDescription>
          </CardHeader>
          <CardContent>
            {/* Hourly availability grid */}
            {(() => {
              const SLOT_LABELS = [
                "9 AM",
                "10 AM",
                "11 AM",
                "12 PM",
                "1 PM",
                "2 PM",
                "3 PM",
                "4 PM",
                "5 PM",
                "6 PM",
                "7 PM",
              ];
              const SLOT_STYLE: Record<string, string> = {
                appointment: "bg-green-100 text-green-700 border-green-300",
                break: "bg-blue-100 text-blue-700 border-blue-300",
                off: "bg-gray-100 text-gray-500 border-gray-300",
                blocked: "bg-red-100 text-red-700 border-red-300",
              };
              const SLOT_SHORT: Record<string, string> = {
                appointment: "Appt",
                break: "Break",
                off: "Off",
                blocked: "Block",
              };
              const days = [
                "monday",
                "tuesday",
                "wednesday",
                "thursday",
                "friday",
                "saturday",
                "sunday",
              ];
              const workingDays = days.filter((d) => profile.workingDays?.[d]);
              const hasAnyAvailability = workingDays.some((d) => {
                const av = profile.daySchedule?.[d]?.availability;
                return av && av.length === 11;
              });

              if (!hasAnyAvailability) {
                return (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                      {days.map((day) => {
                        const isWorking = profile.workingDays?.[day];
                        const sched = profile.daySchedule?.[day];
                        if (!isWorking) {
                          return (
                            <div
                              key={day}
                              className="p-3 rounded-lg border bg-muted/20 text-center"
                            >
                              <p className="text-xs font-medium capitalize text-muted-foreground">
                                {day.slice(0, 3)}
                              </p>
                              <p className="text-xs text-muted-foreground mt-1">
                                Off
                              </p>
                            </div>
                          );
                        }
                        const slots = sched?.slots ?? 8;
                        const biweekly = sched?.biweekly ?? false;
                        return (
                          <div
                            key={day}
                            className="p-3 rounded-lg border bg-primary/5 text-center"
                          >
                            <p className="text-xs font-medium capitalize">
                              {day.slice(0, 3)}
                            </p>
                            <p className="text-lg font-bold mt-1">{slots}</p>
                            <p className="text-xs text-muted-foreground">
                              slots
                            </p>
                            {biweekly && (
                              <p className="text-xs text-amber-600 mt-1">
                                Bi-weekly
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-xs text-muted-foreground italic mt-3">
                      Hourly availability not yet configured. Ask an admin to
                      set up your hour-by-hour schedule.
                    </p>
                  </>
                );
              }

              return (
                <div className="overflow-x-auto w-full">
                  <div className="min-w-[500px] space-y-1">
                    {/* Legend */}
                    <div className="flex flex-wrap gap-2 items-center mb-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        Legend:
                      </span>
                      {Object.entries(SLOT_SHORT).map(([val, label]) => (
                        <span
                          key={val}
                          className={cn(
                            "text-xs px-2 py-0.5 rounded border",
                            SLOT_STYLE[val],
                          )}
                        >
                          {label}
                        </span>
                      ))}
                    </div>
                    {/* Day header row */}
                    <div className="flex items-stretch gap-1">
                      <div className="w-14 shrink-0" />
                      {workingDays.map((day) => {
                        const sched = profile.daySchedule?.[day];
                        const av =
                          sched?.availability &&
                          sched.availability.length === 11
                            ? sched.availability
                            : Array(11).fill("appointment");
                        const apptCount = av.filter(
                          (s: string) => s === "appointment",
                        ).length;
                        const biweekly = sched?.biweekly ?? false;
                        return (
                          <div
                            key={day}
                            className="flex-1 flex flex-col items-center min-w-0"
                          >
                            <p className="text-xs font-medium capitalize">
                              {day.slice(0, 3)}
                            </p>
                            <p className="text-[9px] text-muted-foreground">
                              {apptCount} appt{biweekly ? " · biwkly" : ""}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                    {/* One row per time slot */}
                    {SLOT_LABELS.map((time, slotIndex) => (
                      <div key={slotIndex} className="flex items-center gap-1">
                        <div className="w-14 shrink-0 text-right pr-1">
                          <p className="text-[10px] font-medium text-muted-foreground">
                            {time}
                          </p>
                        </div>
                        {workingDays.map((day) => {
                          const sched = profile.daySchedule?.[day];
                          const availability =
                            sched?.availability &&
                            sched.availability.length === 11
                              ? sched.availability
                              : Array(11).fill("appointment");
                          const slotType =
                            availability[slotIndex] || "appointment";
                          return (
                            <div
                              key={day}
                              className={cn(
                                "flex-1 h-9 min-w-0 rounded border text-[9px] font-medium flex items-center justify-center",
                                SLOT_STYLE[slotType] || SLOT_STYLE.appointment,
                              )}
                              title={`${day} ${time} — ${SLOT_SHORT[slotType] || "Appt"}`}
                            >
                              {SLOT_SHORT[slotType] || "Appt"}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
            <div className="flex justify-between items-center mt-4 p-3 bg-muted/50 rounded-lg">
              <span className="font-medium">
                Total Weekly Appointment Slots
              </span>
              <span className="text-xl font-bold">
                {stats.weeklySlots ?? 0}
              </span>
            </div>
            <div className="flex justify-between items-center mt-2 p-3 bg-muted/50 rounded-lg">
              <span className="font-medium">Slots Remaining (FY)</span>
              <span className="text-xl font-bold">
                {stats.slotsRemaining ?? 0}
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Time Off Request Assistant — hidden for clinicians when admin disables it; admins always see it */}
      {profile &&
        stats &&
        (settings.timeOffEnabled === true || effectiveRole === "Admin") && (
          <div className="no-print" id="time-off-requests" data-pto-anchor>
            <TimeOffAssistant
              context={{
                clinician_name: profile.name,
                hire_date:
                  profile.hireDate && !isNaN(profile.hireDate.getTime())
                    ? format(profile.hireDate, "yyyy-MM-dd")
                    : format(new Date("2000-01-01"), "yyyy-MM-dd"),
                today_date: format(currentDate, "yyyy-MM-dd"),
                visits_completed: stats.totalEarned,
                hours_worked_ytd: stats.totalEarnedFullFY ?? stats.totalEarned,
                plawa_hours_used: (profile.timeOffTaken || [])
                  .filter((t) => t.source === "PLAWA")
                  .reduce((sum, t) => sum + (t.type === "half" ? 4 : 8), 0),
                employer_pto_days_used: (profile.timeOffTaken || [])
                  .filter((t) => t.source === "Employer PTO")
                  .reduce((sum, t) => sum + (t.type === "half" ? 0.5 : 1), 0),
                weeks_remaining: stats.weeksRemaining,
                weeks_off_already_planned: 0,
                annual_visit_target: stats.effectiveReq,
                pace_needed: stats.visitsPerWeekNeeded ?? 0,
                carryover_hours: carryover,
                days_per_week_worked: (() => {
                  const wd = profile.workingDays || {};
                  const count = Object.values(wd).filter(Boolean).length;
                  return count > 0 ? count : 5;
                })(),
                time_off_hours_taken: (() => {
                  const requiredPace = (stats.effectiveReq || 1014) / 48;
                  const daysPerWeek = (() => {
                    const wd = profile.workingDays || {};
                    const count = Object.values(wd).filter(Boolean).length;
                    return count > 0 ? count : 5;
                  })();
                  const hoursPerDay = requiredPace / daysPerWeek;
                  const taken = profile.timeOffTaken || [];
                  return (
                    Math.round(
                      taken.reduce(
                        (sum, t) =>
                          sum +
                          (t.type === "half" ? hoursPerDay / 2 : hoursPerDay),
                        0,
                      ) * 10,
                    ) / 10
                  );
                })(),
              }}
              workingDays={profile.workingDays}
              isPartTime={isPartTime}
              daySchedule={profile.daySchedule}
              holidays={settings.holidays}
              timeOffTaken={profile.timeOffTaken || []}
              isAdminView={effectiveRole === "Admin"}
              onSubmitRequest={
                effectiveRole !== "Admin" && settings.timeOffEnabled === true
                  ? async (dates, source, reason) => {
                      const req: TimeOffRequest = {
                        id: "local_" + Math.random().toString(36).substr(2, 9),
                        clinicianId: profile.id,
                        clinicianName: profile.name,
                        dates,
                        source,
                        reason,
                        status: "Pending",
                        submittedDate: new Date().toISOString(),
                      };
                      await saveTimeOffRequestAsync(req);
                      const { toast } = await import("sonner");
                      toast.success("Time-off request submitted", {
                        description: `${dates.length} day(s) requested — pending admin review`,
                      });
                    }
                  : undefined
              }
              onSaveTimeOffTaken={
                effectiveRole === "Admin"
                  ? async (entries) => {
                      const updated = { ...profile, timeOffTaken: entries };
                      await saveClinicianAsync(updated);
                      setClinicians((prev) =>
                        prev.map((c) => (c.id === profile.id ? updated : c)),
                      );
                    }
                  : undefined
              }
            />
          </div>
        )}

      {/* Monthly Breakdown */}
      <Card id="monthly-breakdown" className="scroll-mt-24">
        <CardHeader>
          <CardTitle>Monthly Breakdown</CardTitle>
          <CardDescription>
            Visit logs for {fyBounds.name}
            <span className="block text-xs mt-1">
              Short visits reduce the total: 30 min = 0.5 visit, 45 min = 0.75
              visit (a full visit = 60 min). Click a month row to see short
              visit details.
            </span>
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
              {clinicianLogs.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={10}
                    className="text-center text-muted-foreground py-4"
                  >
                    No logs recorded yet.
                  </TableCell>
                </TableRow>
              ) : (
                clinicianLogs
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
                          <TableRow
                            key={`${log.id}-detail`}
                            className="bg-muted/20"
                          >
                            <TableCell colSpan={10} className="py-3">
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-sm font-medium">
                                    Short Visit Details (
                                    {svData!.details.length})
                                  </span>
                                  {effectiveRole === "Admin" && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 text-xs"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingMonth({
                                          month: log.month,
                                          year: log.year,
                                        });
                                        setNewShortVisit({
                                          clientIdentifier: "",
                                          date: `${log.year}-${String(log.month + 1).padStart(2, "0")}-01`,
                                          duration: "30 minutes",
                                        });
                                        setShowShortVisitDialog(true);
                                      }}
                                    >
                                      <Plus className="h-3 w-3 mr-1" /> Add
                                      Short Visit
                                    </Button>
                                  )}
                                </div>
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
                                      {effectiveRole === "Admin" &&
                                        d.source === "manual" && (
                                          <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-6 w-6"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleDeleteShortVisit(d);
                                            }}
                                          >
                                            <Trash2 className="h-3 w-3 text-destructive" />
                                          </Button>
                                        )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    );
                  })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Calendar embedded on scorecard (no sidebar for clinicians) */}
      <ClinicianCalendarCard
        settings={safeSettings}
        profile={profile}
        isAdmin={effectiveRole === "Admin"}
        currentUser={userEmail || undefined}
      />

      {/* Add Short Visit Dialog (admin only) */}
      <Dialog
        open={showShortVisitDialog}
        onOpenChange={setShowShortVisitDialog}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Add Short Visit —{" "}
              {editingMonth
                ? `${monthNames[editingMonth.month]} ${editingMonth.year}`
                : ""}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Client Initials</Label>
                <Input
                  placeholder="e.g., AB"
                  maxLength={4}
                  value={newShortVisit.clientIdentifier || ""}
                  onChange={(e) =>
                    setNewShortVisit({
                      ...newShortVisit,
                      clientIdentifier: e.target.value.toUpperCase(),
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Date</Label>
                <Input
                  type="date"
                  value={newShortVisit.date || ""}
                  onChange={(e) =>
                    setNewShortVisit({ ...newShortVisit, date: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Duration</Label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={
                    newShortVisit.duration === "30 minutes"
                      ? "default"
                      : "outline"
                  }
                  size="sm"
                  onClick={() =>
                    setNewShortVisit({
                      ...newShortVisit,
                      duration: "30 minutes",
                    })
                  }
                >
                  30 minutes (0.5 visit)
                </Button>
                <Button
                  type="button"
                  variant={
                    newShortVisit.duration === "45 minutes"
                      ? "default"
                      : "outline"
                  }
                  size="sm"
                  onClick={() =>
                    setNewShortVisit({
                      ...newShortVisit,
                      duration: "45 minutes",
                    })
                  }
                >
                  45 minutes (0.75 visit)
                </Button>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowShortVisitDialog(false)}
            >
              Cancel
            </Button>
            <Button
              onClick={handleAddShortVisit}
              disabled={!newShortVisit.clientIdentifier || !newShortVisit.date}
            >
              Add Short Visit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
