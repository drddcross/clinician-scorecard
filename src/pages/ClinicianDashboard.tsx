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

      {/* Calendar embedded on scorecard (no sidebar for clinicians) */}
      <ClinicianCalendarCard
        settings={safeSettings}
        profile={profile}
        isAdmin={effectiveRole === "Admin"}
        currentUser={userEmail || undefined}
      />
    </div>
  );
}
