// Demo Scorecard — a self-contained mock scorecard for demonstration.
// Uses sample data (no SharePoint calls) so admins can show the experience.
import { useState, Fragment } from "react";
import {
  ClinicianProfile,
  MonthlyVisitLog,
  getClinicianStats,
  getCurrentFiscalYearBounds,
  defaultSettings,
  GlobalSettings,
} from "@/lib/calculations";
import { MOCK_PROFILE, MOCK_LOGS } from "@/lib/mockData";
import { computeYearEndCarryover } from "@/lib/yearSettings";
import { TimeOffAssistant } from "@/components/TimeOffAssistant";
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
import { cn } from "@/lib/utils";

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

export default function DemoScorecard() {
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());
  const currentDate = new Date();
  const fyBounds = getCurrentFiscalYearBounds(currentDate);
  const settings: GlobalSettings = { ...defaultSettings };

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

  const toggleMonth = (key: string) => {
    setExpandedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const getStatusBadge = () => {
    switch (stats.status) {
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
          </Badge>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-6 p-6 max-w-7xl mx-auto">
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

      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 border-b pb-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{profile.name}</h1>
          <p className="text-muted-foreground mt-1">
            Hire Date:{" "}
            {profile.hireDate && !isNaN(profile.hireDate.getTime())
              ? format(profile.hireDate, "MMMM d, yyyy")
              : "N/A"}{" "}
            • {fyBounds.name}
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="text-right">
            <span className="text-sm text-muted-foreground">Requirement</span>
            <div className="text-2xl font-semibold">
              {stats.effectiveReq}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                visits
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Progress Bar */}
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

      {/* Big Numbers */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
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
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Visits Remaining
            </CardTitle>
            <AlertCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {stats.status === "Requirement Met" ? "0" : stats.visitsRemaining}
            </div>
            <p className="text-xs text-muted-foreground">
              To hit prorated goal
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Weeks Left</CardTitle>
            <CalendarDays className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {(stats.weeksRemaining || 0).toFixed(1)}
            </div>
            <p className="text-xs text-muted-foreground">Until Dec 31</p>
          </CardContent>
        </Card>
      </div>

      {/* Pace and Status */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Current Status</CardTitle>
            <CardDescription>
              Pace tracking against the requirement
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center justify-center py-6 space-y-4">
            <div className="scale-150">{getStatusBadge()}</div>
            {stats.status !== "Onboarding" &&
              stats.status !== "Requirement Met" && (
                <p className="text-sm text-center text-muted-foreground max-w-[250px]">
                  You need to average{" "}
                  {(stats.visitsPerWeekNeeded || 0).toFixed(1)} visits per week
                  to hit your goal.
                </p>
              )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Pace Needed</CardTitle>
            <CardDescription>
              Required velocity for remaining time
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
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
                admin: "bg-purple-100 text-purple-700 border-purple-300",
                "office-hours": "bg-amber-100 text-amber-700 border-amber-300",
              };
              const SLOT_SHORT: Record<string, string> = {
                appointment: "Appt",
                break: "Break",
                off: "Off",
                blocked: "Block",
                admin: "Admin",
                "office-hours": "Office",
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
                  <p className="text-xs text-muted-foreground italic">
                    Hourly availability not yet configured.
                  </p>
                );
              }

              return (
                <div className="overflow-x-auto w-full">
                  <div className="min-w-[500px] space-y-1">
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
                        return (
                          <div
                            key={day}
                            className="flex-1 flex flex-col items-center min-w-0"
                          >
                            <p className="text-xs font-medium capitalize">
                              {day.slice(0, 3)}
                            </p>
                            <p className="text-[9px] text-muted-foreground">
                              {apptCount} appt
                            </p>
                          </div>
                        );
                      })}
                    </div>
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

      {/* Time Off Request Assistant (demo) */}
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
                      sum + (t.type === "half" ? hoursPerDay / 2 : hoursPerDay),
                    0,
                  ) * 10,
                ) / 10
              );
            })(),
          }}
          workingDays={profile.workingDays}
          isPartTime={profile.employmentType === "Part-Time"}
          daySchedule={profile.daySchedule}
          holidays={settings.holidays || []}
          timeOffTaken={profile.timeOffTaken || []}
          isAdminView={true}
        />
      </div>

      {/* Monthly Breakdown */}
      <Card id="monthly-breakdown" className="scroll-mt-24">
        <CardHeader>
          <CardTitle>Monthly Breakdown</CardTitle>
          <CardDescription>
            Visit logs for {fyBounds.name}
            <span className="block text-xs mt-1">
              Short visits reduce the total: 30 min = 0.5 visit, 45 min = 0.75
              visit (a full visit = 60 min).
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
              {logs.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={10}
                    className="text-center text-muted-foreground py-4"
                  >
                    No logs recorded yet.
                  </TableCell>
                </TableRow>
              ) : (
                logs
                  .sort((a, b) => b.year - a.year || b.month - a.month)
                  .map((log) => {
                    const rawTotal =
                      log.show +
                      log.noShow +
                      log.cancel +
                      log.lCancel +
                      log.cCancel;
                    const rowKey = `${log.year}-${log.month}`;
                    const isExpanded = expandedMonths.has(rowKey);
                    return (
                      <Fragment key={log.id}>
                        <TableRow
                          className="cursor-pointer hover:bg-muted/50"
                          onClick={() => toggleMonth(rowKey)}
                        >
                          <TableCell className="w-8"></TableCell>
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
                            0
                          </TableCell>
                          <TableCell className="text-right text-muted-foreground">
                            {rawTotal.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right font-semibold">
                            {rawTotal}
                          </TableCell>
                        </TableRow>
                        {isExpanded && (
                          <TableRow className="bg-muted/20">
                            <TableCell colSpan={10} className="py-3">
                              <p className="text-sm text-muted-foreground">
                                No short visit details for this month.
                              </p>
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
    </div>
  );
}
