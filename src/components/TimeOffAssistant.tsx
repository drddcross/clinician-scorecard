import React, { useState, useMemo } from "react";
import {
  evaluateTimeOffRequest,
  TimeOffContext,
  TimeOffEvaluationResult,
} from "@/lib/timeOffCalculator";
import {
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Info,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Award,
  CalendarCheck,
  Send,
  X,
  CalendarDays,
  CalendarPlus,
  Plus,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import {
  format,
  parseISO,
  isSameDay,
  differenceInCalendarDays,
} from "date-fns";
import { cn } from "@/lib/utils";

export interface TimeOffDateEntry {
  date: string; // YYYY-MM-DD
  type: "full" | "half";
  source: "PLAWA" | "Employer PTO" | "Unpaid";
}

interface TimeOffAssistantProps {
  context: TimeOffContext;
  onRequestSubmitted?: (result: TimeOffEvaluationResult) => void;
  onSubmitRequest?: (
    dates: { date: string; type: "full" | "half" }[],
    source: "PLAWA" | "Employer PTO" | "Unpaid",
    reason: string,
  ) => void;
  isAdminView?: boolean;
  workingDays?: Record<string, boolean>;
  daySchedule?: Record<string, { slots: number; biweekly: boolean }>;
  holidays?: { date: string; name: string }[];
  timeOffTaken?: TimeOffDateEntry[];
  onSaveTimeOffTaken?: (entries: TimeOffDateEntry[]) => void;
  isPartTime?: boolean;
}

interface SelectedDate {
  date: Date;
  type: "full" | "half";
}

const dayNameMap: Record<number, string> = {
  0: "sunday",
  1: "monday",
  2: "tuesday",
  3: "wednesday",
  4: "thursday",
  5: "friday",
  6: "saturday",
};

export const TimeOffAssistant: React.FC<TimeOffAssistantProps> = ({
  context,
  onRequestSubmitted,
  onSubmitRequest,
  isAdminView = false,
  workingDays,
  daySchedule,
  holidays = [],
  timeOffTaken = [],
  onSaveTimeOffTaken,
  isPartTime = false,
}) => {
  const [selectedDates, setSelectedDates] = useState<SelectedDate[]>([]);
  const [requestReason, setRequestReason] = useState<string>("");
  const [evaluation, setEvaluation] = useState<TimeOffEvaluationResult | null>(
    null,
  );
  const [showRawOutput, setShowRawOutput] = useState<boolean>(false);
  const [calendarMonth, setCalendarMonth] = useState<Date>(new Date());

  // Admin "Add Previous Time Off" state
  const [adminDate, setAdminDate] = useState<string>("");
  const [adminType, setAdminType] = useState<"full" | "half">("full");
  const [adminSource, setAdminSource] = useState<
    "PLAWA" | "Employer PTO" | "Unpaid"
  >("PLAWA");

  // Check if a date is a working day for this clinician
  const isWorkingDay = (date: Date): boolean => {
    if (!workingDays) return true;
    const dayName = dayNameMap[date.getDay()];
    return workingDays[dayName] === true;
  };

  const isHoliday = (date: Date): boolean => {
    const dateStr = format(date, "yyyy-MM-dd");
    return holidays.some((h) => h.date === dateStr);
  };

  const isAlreadyTaken = (date: Date): boolean => {
    const dateStr = format(date, "yyyy-MM-dd");
    return timeOffTaken.some((t) => t.date === dateStr);
  };

  const isPastDate = (date: Date): boolean => {
    const today = parseISO(context.today_date);
    return differenceInCalendarDays(date, today) < 0;
  };

  const isDateDisabled = (date: Date): boolean => {
    return (
      !isWorkingDay(date) ||
      isHoliday(date) ||
      isAlreadyTaken(date) ||
      isPastDate(date)
    );
  };

  const requestedDays = useMemo(() => {
    return selectedDates.reduce(
      (sum, d) => sum + (d.type === "half" ? 0.5 : 1),
      0,
    );
  }, [selectedDates]);

  const requestedHours = requestedDays * 8;

  const handleDateSelect = (date: Date | undefined) => {
    if (!date || isDateDisabled(date)) return;
    const existing = selectedDates.find((d) => isSameDay(d.date, date));
    if (existing) {
      if (existing.type === "full") {
        setSelectedDates(
          selectedDates.map((d) =>
            isSameDay(d.date, date) ? { ...d, type: "half" as const } : d,
          ),
        );
      } else {
        setSelectedDates(selectedDates.filter((d) => !isSameDay(d.date, date)));
      }
    } else {
      setSelectedDates([...selectedDates, { date, type: "full" }]);
    }
    setEvaluation(null);
  };

  const removeDate = (date: Date) => {
    setSelectedDates(selectedDates.filter((d) => !isSameDay(d.date, date)));
    setEvaluation(null);
  };

  const toggleHalfDay = (date: Date) => {
    setSelectedDates(
      selectedDates.map((d) =>
        isSameDay(d.date, date)
          ? {
              ...d,
              type: d.type === "full" ? ("half" as const) : ("full" as const),
            }
          : d,
      ),
    );
    setEvaluation(null);
  };

  // Admin: Add a previously taken time off date
  const handleAdminAddTimeOff = () => {
    if (!adminDate) return;
    const newEntry: TimeOffDateEntry = {
      date: adminDate,
      type: adminType,
      source: adminSource,
    };
    if (timeOffTaken.some((t) => t.date === adminDate)) return;
    const updated = [...timeOffTaken, newEntry].sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    if (onSaveTimeOffTaken) onSaveTimeOffTaken(updated);
    setAdminDate("");
  };

  const handleAdminRemoveTimeOff = (dateStr: string) => {
    const updated = timeOffTaken.filter((t) => t.date !== dateStr);
    if (onSaveTimeOffTaken) onSaveTimeOffTaken(updated);
  };

  const handleEvaluate = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (requestedDays <= 0) return;

    const result = evaluateTimeOffRequest(context, {
      requested_days: requestedDays,
      request_reason: requestReason.trim() || null,
    });

    setEvaluation(result);
    if (onRequestSubmitted) {
      onRequestSubmitted(result);
    }
  };

  // Preview balances (zero-day request to see current state)
  // Debug: log the exact numbers being used for this clinician
  console.log("[TimeOffAssistant] Context for", context.clinician_name, {
    visits_completed: context.visits_completed,
    hours_worked_ytd: context.hours_worked_ytd,
    annual_visit_target: context.annual_visit_target,
    weeks_remaining: context.weeks_remaining,
    weeks_off_already_planned: context.weeks_off_already_planned,
    hire_date: context.hire_date,
    today_date: context.today_date,
    pace_needed_from_dashboard: context.pace_needed,
    // Derived values:
    accrued_pto_hours: Math.round((context.hours_worked_ytd / 10) * 10) / 10,
    required_pace: Math.round((context.annual_visit_target / 48) * 10) / 10,
    weeks_remaining_after_planned: Math.max(
      0,
      Math.round(
        (context.weeks_remaining - context.weeks_off_already_planned) * 10,
      ) / 10,
    ),
    visits_remaining: Math.max(
      0,
      context.annual_visit_target - context.visits_completed,
    ),
    pace_impact:
      Math.round(
        (context.annual_visit_target / 48 - (context.pace_needed || 0)) *
          Math.max(
            0,
            context.weeks_remaining - context.weeks_off_already_planned,
          ) *
          10,
      ) / 10,
  });

  const previewResult = evaluateTimeOffRequest(context, {
    requested_days: 0,
    request_reason: null,
  });

  // Group time off taken by month for display
  const timeOffByMonth = useMemo(() => {
    const groups: Record<string, TimeOffDateEntry[]> = {};
    for (const entry of timeOffTaken) {
      const monthKey = format(parseISO(entry.date), "MMMM yyyy");
      if (!groups[monthKey]) groups[monthKey] = [];
      groups[monthKey].push(entry);
    }
    return groups;
  }, [timeOffTaken]);

  const disabledModifier = (date: Date) => isDateDisabled(date);
  const takenModifier = (date: Date) => isAlreadyTaken(date);

  const balancePercent = Math.max(
    0,
    Math.min(100, ((previewResult.available_balance + 40) / 160) * 100),
  );

  return (
    <Card className="border-border/60 shadow-md bg-card overflow-hidden no-print">
      <CardHeader className="bg-primary/5 border-b border-border/40 pb-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <CalendarCheck className="w-5 h-5" />
            </div>
            <div>
              <CardTitle className="text-lg font-bold">
                Time Off Request Assistant
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Select specific dates off — only your scheduled work days are
                selectable
              </CardDescription>
            </div>
          </div>
          <Badge
            variant="outline"
            className="bg-background text-xs font-semibold px-2.5 py-1"
          >
            {context.clinician_name}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="p-5 space-y-6">
        {/* TIME OFF ALREADY TAKEN THIS YEAR */}
        {timeOffTaken.length > 0 && (
          <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm font-semibold">
                Time Off Already Taken This Year
              </span>
              <Badge variant="secondary" className="text-xs">
                {timeOffTaken.length} day{timeOffTaken.length !== 1 ? "s" : ""}
              </Badge>
            </div>
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {Object.entries(timeOffByMonth).map(([month, entries]) => (
                <div key={month}>
                  <p className="text-xs font-medium text-muted-foreground mb-1">
                    {month}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {entries
                      .sort((a, b) => a.date.localeCompare(b.date))
                      .map((entry) => (
                        <Badge
                          key={entry.date}
                          variant="outline"
                          className={cn(
                            "text-xs px-2 py-1",
                            entry.source === "PLAWA" &&
                              "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30",
                            entry.source === "Employer PTO" &&
                              "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
                            entry.source === "Unpaid" &&
                              "bg-muted text-muted-foreground",
                          )}
                        >
                          {format(parseISO(entry.date), "MMM d")}
                          {entry.type === "half" && " (½)"}
                          <span className="ml-1 opacity-60">
                            · {entry.source}
                          </span>
                        </Badge>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ADMIN: ADD PREVIOUS TIME OFF */}
        {isAdminView && onSaveTimeOffTaken && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <CalendarPlus className="w-4 h-4 text-amber-600" />
              <span className="text-sm font-semibold">
                Add Previous Time Off (Admin)
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Record time off that was already taken this fiscal year. This
              populates the "Time Off Already Taken" list above and adjusts the
              clinician's available balances.
            </p>
            <div className="flex flex-col sm:flex-row gap-2 items-end">
              <div className="space-y-1.5 flex-1">
                <Label className="text-xs">Date</Label>
                <Input
                  type="date"
                  value={adminDate}
                  onChange={(e) => setAdminDate(e.target.value)}
                  className="bg-background h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Type</Label>
                <select
                  className="flex h-9 rounded-md border border-input bg-background px-3 text-sm"
                  value={adminType}
                  onChange={(e) =>
                    setAdminType(e.target.value as "full" | "half")
                  }
                >
                  <option value="full">Full Day</option>
                  <option value="half">Half Day</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Source</Label>
                <select
                  className="flex h-9 rounded-md border border-input bg-background px-3 text-sm"
                  value={adminSource}
                  onChange={(e) =>
                    setAdminSource(
                      e.target.value as "PLAWA" | "Employer PTO" | "Unpaid",
                    )
                  }
                >
                  <option value="PLAWA">PLAWA</option>
                  <option value="Employer PTO">Employer PTO</option>
                  <option value="Unpaid">Unpaid</option>
                </select>
              </div>
              <Button
                type="button"
                size="sm"
                className="h-9"
                disabled={!adminDate}
                onClick={handleAdminAddTimeOff}
              >
                <Plus className="w-4 h-4 mr-1" /> Add
              </Button>
            </div>
            {timeOffTaken.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-amber-500/20">
                <p className="text-xs font-medium text-muted-foreground">
                  Recorded time off ({timeOffTaken.length}):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {timeOffTaken
                    .sort((a, b) => a.date.localeCompare(b.date))
                    .map((entry) => (
                      <Badge
                        key={entry.date}
                        variant="outline"
                        className={cn(
                          "text-xs px-2 py-1 gap-1",
                          entry.source === "PLAWA" &&
                            "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30",
                          entry.source === "Employer PTO" &&
                            "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
                          entry.source === "Unpaid" &&
                            "bg-muted text-muted-foreground",
                        )}
                      >
                        {format(parseISO(entry.date), "MMM d, yyyy")}
                        {entry.type === "half" && " (½)"}
                        <span className="opacity-60">· {entry.source}</span>
                        <button
                          type="button"
                          className="ml-1 hover:text-destructive"
                          onClick={() => handleAdminRemoveTimeOff(entry.date)}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </Badge>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* BLENDED PTO BALANCE BANNER — hidden for part-timers (no PTO balance) */}
        {!isPartTime && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Clinical Hours Accrued */}
            <div className="p-3.5 rounded-xl border border-border bg-background/60 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-blue-500" /> Clinical Hours
                  Accrued
                </span>
              </div>
              <div className="mt-1">
                <div className="text-xl font-bold text-foreground">
                  {previewResult.accrued_pto_hours.toFixed(1)}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    hrs
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Based on {previewResult.clinical_hours_ytd.toFixed(1)}{" "}
                  clinical hours (1 hr per 10 worked)
                </p>
              </div>
            </div>

            {/* Pace Impact */}
            <div className="p-3.5 rounded-xl border border-border bg-background/60 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-purple-500" /> Pace
                  Impact
                </span>
                <Badge
                  variant="outline"
                  className={cn(
                    "text-[10px] px-1.5 py-0",
                    previewResult.pace_impact_hours >= 0
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
                      : "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30",
                  )}
                >
                  {previewResult.pace_impact_hours >= 0 ? "Ahead" : "Behind"}
                </Badge>
              </div>
              <div className="mt-1">
                <div className="text-xl font-bold text-foreground">
                  {previewResult.pace_impact_hours > 0 ? "+" : ""}
                  {previewResult.pace_impact_hours.toFixed(1)}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    hrs
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  ({previewResult.required_pace.toFixed(1)} −{" "}
                  {previewResult.pace_needed.toFixed(1)}) ×{" "}
                  {previewResult.weeks_remaining_after_planned.toFixed(1)} ={" "}
                  {previewResult.pace_impact_hours.toFixed(1)}
                </p>
                <p className="text-[10px] text-muted-foreground/70 mt-0.5">
                  Required pace − pace needed × weeks left
                </p>
              </div>
            </div>

            {/* Time Off Already Taken */}
            <div className="p-3.5 rounded-xl border border-border bg-background/60 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 text-amber-500" /> Time
                  Off Taken
                </span>
                <Badge
                  variant="outline"
                  className="text-[10px] px-1.5 py-0 bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30"
                >
                  {timeOffTaken.length} day
                  {timeOffTaken.length !== 1 ? "s" : ""}
                </Badge>
              </div>
              <div className="mt-1">
                <div className="text-xl font-bold text-foreground">
                  −{previewResult.time_off_hours_taken.toFixed(1)}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    hrs
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {previewResult.hours_per_day_off.toFixed(1)} hrs/day ={" "}
                  {previewResult.required_pace.toFixed(1)} visits/wk ÷{" "}
                  {context.days_per_week_worked} days/wk
                </p>
              </div>
            </div>

            {/* Available Balance */}
            <div className="p-3.5 rounded-xl border border-border bg-background/60 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-emerald-500" /> Available
                  Balance
                </span>
                <Badge
                  variant="outline"
                  className={cn(
                    "text-[10px] px-1.5 py-0",
                    previewResult.is_eligible
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
                      : "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30",
                  )}
                >
                  {previewResult.is_eligible ? "Eligible" : "Waiting Period"}
                </Badge>
              </div>
              <div className="mt-1">
                <div className="text-xl font-bold text-foreground">
                  {previewResult.available_balance.toFixed(1)}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    hrs
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Accrued + pace impact − time off taken
                </p>
              </div>
              <Progress
                value={balancePercent}
                className="h-1.5 mt-2.5 bg-muted"
              />
            </div>
          </div>
        )}

        {isPartTime && (
          <div className="rounded-xl border border-blue-500/30 bg-blue-50/50 dark:bg-blue-950/20 p-4 flex items-start gap-3">
            <Info className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold">
                Part-Time Time-Off Request
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Part-time clinicians are paid per visit and don't accrue PTO.
                Select the dates you need off below and submit — your request
                will be sent to an admin as a notification.
              </p>
            </div>
          </div>
        )}

        {/* DATE SELECTION */}
        <form onSubmit={handleEvaluate} className="space-y-4 pt-2">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Calendar Picker */}
            <div className="space-y-2">
              <Label className="text-sm font-semibold">Select Dates Off</Label>
              <div className="text-xs text-muted-foreground space-y-0.5">
                <p>• Click a work day to select it (full day)</p>
                <p>
                  • Click again to switch to half day, click again to remove
                </p>
                <p>• Only your scheduled work days are selectable</p>
              </div>
              <div className="rounded-xl border border-border bg-background/60 p-2 flex justify-center">
                <CalendarPicker
                  mode="single"
                  month={calendarMonth}
                  onMonthChange={setCalendarMonth}
                  onSelect={handleDateSelect}
                  disabled={disabledModifier}
                  modifiers={{
                    taken: takenModifier,
                  }}
                  modifiersClassNames={{
                    taken:
                      "bg-blue-100 text-blue-700 line-through dark:bg-blue-900/30 dark:text-blue-400",
                  }}
                  className="compact-calendar"
                />
              </div>
            </div>

            {/* Selected Dates List */}
            <div className="space-y-2">
              <Label className="text-sm font-semibold">
                Selected Dates ({selectedDates.length})
              </Label>
              {selectedDates.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-muted/20 p-6 text-center">
                  <Calendar className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">
                    No dates selected yet. Click on the calendar to pick your
                    days off.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {selectedDates
                    .sort((a, b) => a.date.getTime() - b.date.getTime())
                    .map((sd) => (
                      <div
                        key={sd.date.toISOString()}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-border bg-background/60"
                      >
                        <div className="flex items-center gap-2">
                          <div className="flex flex-col items-center justify-center w-10 h-10 rounded-lg bg-primary/10 text-primary">
                            <span className="text-[10px] font-medium uppercase">
                              {format(sd.date, "EEE")}
                            </span>
                            <span className="text-sm font-bold leading-none">
                              {format(sd.date, "d")}
                            </span>
                          </div>
                          <div>
                            <p className="text-sm font-medium">
                              {format(sd.date, "EEEE, MMM d, yyyy")}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {sd.type === "half"
                                ? "Half day (4 hrs)"
                                : "Full day (8 hrs)"}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs px-2"
                            onClick={() => toggleHalfDay(sd.date)}
                          >
                            {sd.type === "full" ? "Make ½" : "Make Full"}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                            onClick={() => removeDate(sd.date)}
                          >
                            <X className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                </div>
              )}

              {selectedDates.length > 0 && (
                <div className="flex items-center justify-between p-3 rounded-lg bg-primary/5 border border-primary/20">
                  <span className="text-sm font-medium">Total Requested:</span>
                  <div className="flex items-center gap-3">
                    <Badge variant="outline" className="text-sm font-semibold">
                      {requestedDays.toFixed(1)} day
                      {requestedDays !== 1 ? "s" : ""}
                    </Badge>
                    <Badge variant="outline" className="text-sm font-semibold">
                      {requestedHours.toFixed(1)} hrs
                    </Badge>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="request_reason"
              className="text-xs font-medium text-muted-foreground"
            >
              Optional Reason
            </Label>
            <Input
              id="request_reason"
              type="text"
              value={requestReason}
              onChange={(e) => setRequestReason(e.target.value)}
              placeholder="e.g. Personal vacation or wellness day"
              className="bg-background text-sm"
            />
          </div>

          {!isPartTime && (
            <Button
              type="submit"
              disabled={requestedDays <= 0}
              className="w-full sm:w-auto font-semibold gap-2"
            >
              <Send className="w-4 h-4" /> Evaluate Request (
              {requestedDays.toFixed(1)} day{requestedDays !== 1 ? "s" : ""})
            </Button>
          )}
          {!isAdminView && onSubmitRequest && (
            <Button
              type="button"
              disabled={requestedDays <= 0}
              onClick={() => {
                const dates = selectedDates
                  .sort((a, b) => a.date.getTime() - b.date.getTime())
                  .map((d) => ({
                    date: format(d.date, "yyyy-MM-dd"),
                    type: d.type,
                  }));
                onSubmitRequest(
                  dates,
                  isPartTime ? "Unpaid" : "PLAWA",
                  requestReason.trim(),
                );
                setSelectedDates([]);
                setRequestReason("");
                setEvaluation(null);
              }}
              className="w-full sm:w-auto font-semibold gap-2"
            >
              <CalendarPlus className="w-4 h-4" />{" "}
              {isPartTime
                ? "Submit Time-Off Request"
                : "Submit Time-Off Request"}{" "}
              ({requestedDays.toFixed(1)} day{requestedDays !== 1 ? "s" : ""})
            </Button>
          )}
        </form>

        {/* EVALUATION RESULTS */}
        {evaluation && (
          <div className="space-y-5 pt-4 border-t border-border animate-in fade-in-50 duration-300">
            {/* Overall Decision Banner */}
            <div
              className={cn(
                "p-4 rounded-xl border flex items-start gap-3",
                evaluation.decision === "APPROVED"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-300"
                  : evaluation.decision === "PARTIALLY APPROVED"
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-300"
                    : evaluation.decision === "PENDING — MANAGER REVIEW"
                      ? "bg-orange-500/10 border-orange-500/30 text-orange-900 dark:text-orange-300"
                      : "bg-destructive/10 border-destructive/30 text-destructive dark:text-red-300",
              )}
            >
              {evaluation.decision === "APPROVED" && (
                <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              )}
              {evaluation.decision === "PARTIALLY APPROVED" && (
                <AlertTriangle className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              )}
              {evaluation.decision === "PENDING — MANAGER REVIEW" && (
                <AlertTriangle className="w-6 h-6 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />
              )}
              {evaluation.decision === "DENIED" && (
                <XCircle className="w-6 h-6 text-destructive shrink-0 mt-0.5" />
              )}

              <div className="space-y-1 flex-1">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h4 className="font-bold text-base tracking-tight">
                    OVERALL DECISION: {evaluation.decision}
                  </h4>
                  <Badge
                    variant="outline"
                    className="font-mono text-xs bg-background/80 px-2 py-0.5"
                  >
                    Requested: {evaluation.requested_days.toFixed(1)} days (
                    {evaluation.requested_hours.toFixed(1)} hrs)
                  </Badge>
                </div>

                {/* Selected dates summary in results */}
                {selectedDates.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {selectedDates
                      .sort((a, b) => a.date.getTime() - b.date.getTime())
                      .map((sd) => (
                        <span
                          key={sd.date.toISOString()}
                          className="text-[11px] bg-background/60 px-1.5 py-0.5 rounded"
                        >
                          {format(sd.date, "MMM d")}
                          {sd.type === "half" ? " (½)" : ""}
                        </span>
                      ))}
                  </div>
                )}

                {evaluation.decision === "APPROVED" &&
                  evaluation.approval_note && (
                    <p className="text-xs leading-relaxed opacity-90">
                      {evaluation.approval_note} Your balance after approval
                      will be{" "}
                      <strong className="font-bold">
                        {evaluation.balance_after.toFixed(1)} hrs
                      </strong>
                      .
                      {evaluation.balance_after < 0 &&
                        ` (${Math.abs(evaluation.balance_after).toFixed(1)} hrs borrowed against future clinical work)`}
                    </p>
                  )}

                {evaluation.decision === "PARTIALLY APPROVED" && (
                  <p className="text-xs leading-relaxed opacity-90">
                    <strong className="font-bold">
                      {evaluation.approved_hours.toFixed(1)} hrs
                    </strong>{" "}
                    approved. The remaining{" "}
                    <strong className="font-bold">
                      {evaluation.denied_hours.toFixed(1)} hrs
                    </strong>{" "}
                    exceed the maximum borrowing limit of 40 hours and require
                    manager approval as unpaid leave.
                  </p>
                )}

                {evaluation.decision === "PENDING — MANAGER REVIEW" && (
                  <p className="text-xs leading-relaxed opacity-90">
                    Your available balance has reached its borrowing floor.
                    Additional time off requires manager approval as unpaid
                    leave. Your manager has been notified.
                  </p>
                )}

                {evaluation.decision === "DENIED" &&
                  evaluation.denial_reason && (
                    <p className="text-xs leading-relaxed opacity-90">
                      {evaluation.denial_reason}
                    </p>
                  )}
              </div>
            </div>

            {/* BLENDED BALANCE BREAKDOWN */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Balance Breakdown */}
              <div className="p-4 rounded-xl border border-border bg-background/50 space-y-3">
                <div className="flex items-center justify-between border-b border-border/40 pb-2">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-blue-500" />
                    <span className="font-bold text-sm">
                      Your Blended PTO Balance
                    </span>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1 border-b border-border/20">
                    <span className="text-muted-foreground">
                      Clinical hours accrued:
                    </span>
                    <span className="font-bold">
                      {evaluation.accrued_pto_hours.toFixed(1)} hrs
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border/20">
                    <span className="text-muted-foreground">
                      Pace projection:
                    </span>
                    <span
                      className={cn(
                        "font-bold",
                        evaluation.pace_impact_hours >= 0
                          ? "text-emerald-600"
                          : "text-amber-600",
                      )}
                    >
                      {evaluation.pace_impact_hours > 0 ? "+" : ""}
                      {evaluation.pace_impact_hours.toFixed(1)} hrs
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border/20">
                    <span className="text-muted-foreground">
                      Time off already taken:
                    </span>
                    <span className="font-bold text-amber-600">
                      −{evaluation.time_off_hours_taken.toFixed(1)} hrs
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border/20">
                    <span className="text-muted-foreground">
                      Available balance:
                    </span>
                    <span className="font-bold text-foreground">
                      {evaluation.available_balance.toFixed(1)} hrs
                    </span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-muted-foreground">
                      Balance after request:
                    </span>
                    <span
                      className={cn(
                        "font-semibold",
                        evaluation.balance_after < 0
                          ? "text-amber-600"
                          : "text-foreground",
                      )}
                    >
                      {evaluation.balance_after.toFixed(1)} hrs
                    </span>
                  </div>
                </div>
              </div>

              {/* Pace Snapshot */}
              <div className="p-4 rounded-xl border border-border bg-background/50 space-y-3">
                <div className="flex items-center justify-between border-b border-border/40 pb-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-purple-500" />
                    <span className="font-bold text-sm">Pace Snapshot</span>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1 border-b border-border/20">
                    <span className="text-muted-foreground">
                      Your required pace:
                    </span>
                    <span className="font-bold">
                      {evaluation.required_pace.toFixed(1)} visits/wk
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border/20">
                    <span className="text-muted-foreground">
                      Your current avg pace:
                    </span>
                    <span className="font-bold">
                      {evaluation.current_avg_pace.toFixed(1)} visits/wk
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border/20">
                    <span className="text-muted-foreground">
                      Weeks remaining:
                    </span>
                    <span className="font-bold">
                      {evaluation.weeks_remaining_after_planned.toFixed(1)}{" "}
                      weeks
                    </span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-muted-foreground">
                      Visits still needed:
                    </span>
                    <span className="font-bold">
                      {evaluation.visits_remaining}
                    </span>
                  </div>
                  {!evaluation.is_ahead_of_pace && (
                    <div className="p-2.5 rounded-lg bg-amber-500/10 text-amber-800 dark:text-amber-300 text-[11px] font-medium">
                      At your current pace you are projected to finish at{" "}
                      {evaluation.projected_total} visits —{" "}
                      {Math.abs(evaluation.surplus_or_shortfall)} short of your
                      target.
                    </div>
                  )}
                  {evaluation.is_ahead_of_pace && (
                    <div className="p-2.5 rounded-lg bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 text-[11px] font-medium">
                      At your current pace you are projected to finish at{" "}
                      {evaluation.projected_total} visits —{" "}
                      {evaluation.surplus_or_shortfall} above your target.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* RAW FORMATTED RESPONSE TOGGLE */}
            <div className="pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-xs text-muted-foreground hover:text-foreground p-0 h-auto gap-1"
                onClick={() => setShowRawOutput(!showRawOutput)}
              >
                {showRawOutput ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" /> Hide Formatted
                    Decision Summary
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" /> View Formatted
                    Decision Summary Text
                  </>
                )}
              </Button>

              {showRawOutput && (
                <div className="mt-3 p-4 rounded-xl bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed whitespace-pre-wrap border border-slate-800 shadow-inner">
                  {evaluation.formatted_output}
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
