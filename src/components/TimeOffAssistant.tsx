// TimeOffAssistant — slot-based time-off request UI. Clinicians pick a day,
// then choose which appointment slots to take off (each slot = 1 clinical hr).
// The heavy evaluation-results and admin-section UIs live in dedicated modules.
import React, { useState, useMemo } from "react";
import {
  evaluateTimeOffRequest,
  TimeOffContext,
  TimeOffEvaluationResult,
} from "@/lib/timeOffCalculator";
import {
  Calendar,
  Info,
  Send,
  X,
  CalendarCheck,
  CalendarPlus,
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
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import {
  format,
  parseISO,
  isSameDay,
  differenceInCalendarDays,
} from "date-fns";
import { cn } from "@/lib/utils";
import { BalanceBanner } from "@/components/BalanceBanner";
import { TimeOffEvaluationResults } from "@/components/TimeOffEvaluationResults";
import {
  TimeOffAdminSection,
  TimeOffDateEntry,
} from "@/components/TimeOffAdminSection";
import {
  dayNameMap,
  getDayAvailability,
  getWorkSlotIndices,
  slotLabels,
} from "@/lib/timeOffSlots";
import { SLOT_TIMES } from "@/lib/calculations";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AlertTriangle } from "lucide-react";

interface SelectedDate {
  date: Date;
  selectedSlots: number[]; // availability indices the clinician wants off
  slotTimes: string[];
}

export interface TimeOffAssistantProps {
  context: TimeOffContext;
  onRequestSubmitted?: (result: TimeOffEvaluationResult) => void;
  onSubmitRequest?: (
    dates: {
      date: string;
      type: "full" | "half";
      slots?: number;
      slotTimes?: string[];
    }[],
    source: "PLAWA" | "Employer PTO" | "Unpaid",
    reason: string,
  ) => void;
  isAdminView?: boolean;
  workingDays?: Record<string, boolean>;
  daySchedule?: Record<string, import("@/lib/calculations").DaySchedule>;
  holidays?: { date: string; name: string }[];
  timeOffTaken?: TimeOffDateEntry[];
  onSaveTimeOffTaken?: (entries: TimeOffDateEntry[]) => void;
  isPartTime?: boolean;
  initialSelectedDates?: { date: string; selectedSlots: number[] }[];
}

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
  initialSelectedDates,
}) => {
  const [selectedDates, setSelectedDates] = useState<SelectedDate[]>(() =>
    (initialSelectedDates || []).map((d) => ({
      date: parseISO(d.date),
      selectedSlots: d.selectedSlots,
      slotTimes: slotLabels(d.selectedSlots),
    })),
  );
  const [requestReason, setRequestReason] = useState<string>("");
  const [evaluation, setEvaluation] = useState<TimeOffEvaluationResult | null>(
    null,
  );
  const [calendarMonth, setCalendarMonth] = useState<Date>(new Date());
  const [unpaidNotice, setUnpaidNotice] = useState<{
    deniedHours: number;
  } | null>(null);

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

  // Minimum notice: requests must be at least 2 weeks (14 days) out.
  const MIN_NOTICE_DAYS = 14;

  const isDateDisabled = (date: Date): boolean => {
    if (!isWorkingDay(date) || isHoliday(date)) return true;
    const today = parseISO(context.today_date);
    const diff = differenceInCalendarDays(date, today);
    if (diff < 0 || diff < MIN_NOTICE_DAYS) return true;
    if (isAlreadyTaken(date)) return true;
    const dayName = dayNameMap[date.getDay()];
    return getWorkSlotIndices(daySchedule, dayName).length === 0;
  };

  const requestedHours = useMemo(
    () => selectedDates.reduce((sum, d) => sum + d.selectedSlots.length, 0),
    [selectedDates],
  );

  const toggleSlot = (date: Date, slotIndex: number) => {
    setSelectedDates((prev) => {
      const existing = prev.find((d) => isSameDay(d.date, date));
      if (existing) {
        const has = existing.selectedSlots.includes(slotIndex);
        const selectedSlots = has
          ? existing.selectedSlots.filter((s) => s !== slotIndex)
          : [...existing.selectedSlots, slotIndex].sort((a, b) => a - b);
        if (selectedSlots.length === 0) {
          return prev.filter((d) => !isSameDay(d.date, date));
        }
        return prev.map((d) =>
          isSameDay(d.date, date)
            ? { ...d, selectedSlots, slotTimes: slotLabels(selectedSlots) }
            : d,
        );
      }
      return [
        ...prev,
        {
          date,
          selectedSlots: [slotIndex],
          slotTimes: slotLabels([slotIndex]),
        },
      ];
    });
    setEvaluation(null);
  };

  const handleDateSelect = (date: Date | undefined) => {
    if (!date || isDateDisabled(date)) return;
    const existing = selectedDates.find((d) => isSameDay(d.date, date));
    if (existing) {
      setSelectedDates(selectedDates.filter((d) => !isSameDay(d.date, date)));
      setEvaluation(null);
      return;
    }
    // Add the day with no slots pre-selected; the clinician then chooses
    // which specific slots to take off (each = 1 clinical hour).
    setSelectedDates([
      ...selectedDates,
      {
        date,
        selectedSlots: [],
        slotTimes: [],
      },
    ]);
    setEvaluation(null);
  };

  const removeDate = (date: Date) => {
    setSelectedDates(selectedDates.filter((d) => !isSameDay(d.date, date)));
    setEvaluation(null);
  };

  const selectAllSlots = (date: Date) => {
    const dayName = dayNameMap[date.getDay()];
    const workIndices = getWorkSlotIndices(daySchedule, dayName);
    setSelectedDates((prev) =>
      prev.map((d) =>
        isSameDay(d.date, date)
          ? {
              ...d,
              selectedSlots: workIndices,
              slotTimes: slotLabels(workIndices),
            }
          : d,
      ),
    );
    setEvaluation(null);
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (requestedHours <= 0) return;
    // Full-timers: evaluate the balance impact and show the breakdown.
    let result: TimeOffEvaluationResult | null = null;
    if (!isPartTime) {
      result = evaluateTimeOffRequest(context, {
        requested_hours: requestedHours,
        request_reason: requestReason.trim() || null,
      });
      setEvaluation(result);
      if (onRequestSubmitted) onRequestSubmitted(result);
    }
    // Clinicians (non-admin with a submit handler): actually submit the request.
    if (!isAdminView && onSubmitRequest) {
      const dates = selectedDates
        .slice()
        .sort((a, b) => a.date.getTime() - b.date.getTime())
        .map((d) => ({
          date: format(d.date, "yyyy-MM-dd"),
          type: (d.selectedSlots.length === 1 ? "half" : "full") as
            "full" | "half",
          slots: d.selectedSlots.length,
          slotTimes: d.slotTimes,
        }));
      onSubmitRequest(
        dates,
        isPartTime ? "Unpaid" : "PLAWA",
        requestReason.trim(),
      );
      // Auto-approval stops at the -40 hr borrowing floor. Any leave beyond
      // that is submitted for manager approval as unpaid — notify clinician.
      if (
        result &&
        (result.decision === "PARTIALLY APPROVED" ||
          result.decision === "PENDING — MANAGER REVIEW")
      ) {
        setUnpaidNotice({ deniedHours: result.denied_hours });
      }
      setSelectedDates([]);
      setRequestReason("");
      if (isPartTime) setEvaluation(null);
    }
  };

  const previewResult = evaluateTimeOffRequest(context, {
    requested_hours: 0,
    request_reason: null,
  });

  const balancePercent = Math.max(
    0,
    Math.min(100, ((previewResult.available_balance + 40) / 160) * 100),
  );

  const disabledModifier = (date: Date) => isDateDisabled(date);
  const takenModifier = (date: Date) => isAlreadyTaken(date);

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
                Select a day, then choose which work slots to take off — each
                slot is 1 clinical hour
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
        <TimeOffAdminSection
          timeOffTaken={timeOffTaken}
          onSaveTimeOffTaken={onSaveTimeOffTaken}
          daySchedule={daySchedule}
          showAdminAdd={isAdminView}
        />

        {!isPartTime && (
          <BalanceBanner
            previewResult={previewResult}
            context={context}
            timeOffTakenCount={timeOffTaken.length}
            balancePercent={balancePercent}
          />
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
                Select the dates and slots you need off below and submit — your
                request will be sent to an admin as a notification.
              </p>
            </div>
          </div>
        )}

        {/* DATE + SLOT SELECTION */}
        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-sm font-semibold">Select Dates Off</Label>
              <div className="text-xs text-muted-foreground space-y-0.5">
                <p>
                  • Click a work day to add it, then select the slots you want
                  off
                </p>
                <p>• Click a selected day again to remove it</p>
                <p>• Each selected slot = 1 clinical hour off</p>
                <p>• 2 weeks (14 days) minimum notice required</p>
                <p>• Only days with appointment slots are selectable</p>
              </div>
              <div className="rounded-xl border border-border bg-background/60 p-2 flex justify-center">
                <CalendarPicker
                  mode="single"
                  month={calendarMonth}
                  onMonthChange={setCalendarMonth}
                  onSelect={handleDateSelect}
                  disabled={disabledModifier}
                  modifiers={{ taken: takenModifier }}
                  modifiersClassNames={{
                    taken:
                      "bg-blue-100 text-blue-700 line-through dark:bg-blue-900/30 dark:text-blue-400",
                  }}
                  className="compact-calendar"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-semibold">
                Selected Dates ({selectedDates.length})
              </Label>
              {selectedDates.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-muted/20 p-6 text-center">
                  <Calendar className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">
                    No dates selected yet. Click on the calendar to pick your
                    days off, then choose which slots to take off.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[28rem] overflow-y-auto">
                  {selectedDates
                    .sort((a, b) => a.date.getTime() - b.date.getTime())
                    .map((sd) => {
                      const dayName = dayNameMap[sd.date.getDay()];
                      const workIndices = getWorkSlotIndices(
                        daySchedule,
                        dayName,
                      );
                      const avail = getDayAvailability(daySchedule, dayName);
                      return (
                        <div
                          key={sd.date.toISOString()}
                          className="p-2.5 rounded-lg border border-border bg-background/60 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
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
                                {sd.selectedSlots.length === 0 ? (
                                  <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                                    Select the slots you wish to take off below
                                  </p>
                                ) : (
                                  <p className="text-xs text-muted-foreground">
                                    {sd.selectedSlots.length} slot
                                    {sd.selectedSlots.length !== 1
                                      ? "s"
                                      : ""} · {sd.selectedSlots.length} clinical
                                    hr
                                    {sd.selectedSlots.length !== 1 ? "s" : ""}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs px-2"
                                onClick={() => selectAllSlots(sd.date)}
                              >
                                All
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
                          <div className="flex flex-wrap gap-1.5 pl-12">
                            {workIndices.map((i) => {
                              const active = sd.selectedSlots.includes(i);
                              return (
                                <button
                                  key={i}
                                  type="button"
                                  onClick={() => toggleSlot(sd.date, i)}
                                  className={cn(
                                    "text-[11px] px-2 py-1 rounded border transition-colors",
                                    active
                                      ? "bg-primary text-primary-foreground border-primary"
                                      : avail[i] === "appointment"
                                        ? "bg-green-50 text-green-700 border-green-300 dark:bg-green-950/30 dark:text-green-400 dark:border-green-800 hover:bg-green-100"
                                        : "bg-muted/40 text-muted-foreground/60 border-border line-through",
                                  )}
                                  title={
                                    avail[i] === "appointment"
                                      ? "Appointment slot — taking off"
                                      : avail[i]
                                  }
                                >
                                  {SLOT_TIMES[i]}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}

              {selectedDates.length > 0 && (
                <div className="flex items-center justify-between p-3 rounded-lg bg-primary/5 border border-primary/20">
                  <span className="text-sm font-medium">Total Requested:</span>
                  <Badge variant="outline" className="text-sm font-semibold">
                    {requestedHours} hr{requestedHours !== 1 ? "s" : ""}
                  </Badge>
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

          {(!isPartTime || onSubmitRequest) && (
            <Button
              type="submit"
              disabled={requestedHours <= 0}
              className="w-full sm:w-auto font-semibold gap-2"
            >
              {isPartTime ? (
                <>
                  <CalendarPlus className="w-4 h-4" /> Submit Time-Off Request (
                  {requestedHours} hr{requestedHours !== 1 ? "s" : ""})
                </>
              ) : isAdminView ? (
                <>
                  <Send className="w-4 h-4" /> Evaluate Request (
                  {requestedHours} hr{requestedHours !== 1 ? "s" : ""})
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" /> Submit ({requestedHours} hr
                  {requestedHours !== 1 ? "s" : ""})
                </>
              )}
            </Button>
          )}
        </form>

        {evaluation && (
          <TimeOffEvaluationResults
            evaluation={evaluation}
            selectedDates={selectedDates}
          />
        )}
      </CardContent>

      <AlertDialog
        open={unpaidNotice !== null}
        onOpenChange={(open) => {
          if (!open) setUnpaidNotice(null);
        }}
      >
        <AlertDialogContent className="bg-white dark:bg-card max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-5 h-5" />
              Unpaid Leave Notice
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm text-foreground space-y-2">
              <span className="block">
                Your request has been submitted for approval. Because your
                balance would drop below the -40 hour borrowing limit,{" "}
                <strong className="text-amber-600 dark:text-amber-400">
                  {unpaidNotice?.deniedHours} hour
                  {unpaidNotice?.deniedHours !== 1 ? "s" : ""} of this leave
                  will be unpaid
                </strong>{" "}
                and require manager approval.
              </span>
              <span className="block text-muted-foreground">
                Please acknowledge that you understand this leave will be unpaid
                pending manager review.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction
              className="bg-amber-600 hover:bg-amber-700 text-white"
              onClick={() => setUnpaidNotice(null)}
            >
              I Acknowledge
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
};
