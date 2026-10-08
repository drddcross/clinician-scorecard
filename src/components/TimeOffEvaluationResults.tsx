// TimeOffEvaluationResults — the decision banner, balance breakdown, pace
// snapshot, and formatted-output toggle shown after a clinician evaluates a
// time-off request. Extracted from TimeOffAssistant to keep it manageable.
import React, { useState } from "react";
import {
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { format, isSameDay } from "date-fns";
import { cn } from "@/lib/utils";
import type { TimeOffEvaluationResult } from "@/lib/timeOffCalculator";

interface SelectedDate {
  date: Date;
  selectedSlots: number[];
  slotTimes: string[];
}

interface Props {
  evaluation: TimeOffEvaluationResult;
  selectedDates: SelectedDate[];
}

export const TimeOffEvaluationResults: React.FC<Props> = ({
  evaluation,
  selectedDates,
}) => {
  const [showRawOutput, setShowRawOutput] = useState(false);

  return (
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
              Requested: {evaluation.requested_hours.toFixed(1)} hrs
            </Badge>
          </div>

          {selectedDates.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {selectedDates
                .sort((a, b) => a.date.getTime() - b.date.getTime())
                .map((sd) => (
                  <span
                    key={sd.date.toISOString()}
                    className="text-[11px] bg-background/60 px-1.5 py-0.5 rounded"
                  >
                    {format(sd.date, "MMM d")} ({sd.selectedSlots.length}h)
                  </span>
                ))}
            </div>
          )}

          {evaluation.decision === "APPROVED" && evaluation.approval_note && (
            <p className="text-xs leading-relaxed opacity-90">
              {evaluation.approval_note} Your balance after approval will be{" "}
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
              exceed the maximum borrowing limit of 40 hours and require manager
              approval as unpaid leave.
            </p>
          )}

          {evaluation.decision === "PENDING — MANAGER REVIEW" && (
            <p className="text-xs leading-relaxed opacity-90">
              Your available balance has reached its borrowing floor. Additional
              time off requires manager approval as unpaid leave. Your manager
              has been notified.
            </p>
          )}

          {evaluation.decision === "DENIED" && evaluation.denial_reason && (
            <p className="text-xs leading-relaxed opacity-90">
              {evaluation.denial_reason}
            </p>
          )}
        </div>
      </div>

      {/* BLENDED BALANCE BREAKDOWN */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl border border-border bg-card shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-border/40 pb-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-500" />
              <span className="font-bold text-sm">
                Your Blended PTO Balance
              </span>
            </div>
          </div>
          <div className="space-y-2 text-xs">
            {evaluation.carryover_hours !== 0 && (
              <div className="flex justify-between py-1 border-b border-border/20">
                <span className="text-muted-foreground">
                  Carried over from last year:
                </span>
                <span className="font-bold text-indigo-600">
                  {evaluation.carryover_hours > 0 ? "+" : ""}
                  {evaluation.carryover_hours.toFixed(1)} hrs
                </span>
              </div>
            )}
            <div className="flex justify-between py-1 border-b border-border/20">
              <span className="text-muted-foreground">
                Clinical hours accrued:
              </span>
              <span className="font-bold">
                {evaluation.accrued_pto_hours.toFixed(1)} hrs
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/20">
              <span className="text-muted-foreground">Pace projection:</span>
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
              <span className="text-muted-foreground">Available balance:</span>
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

        <div className="p-4 rounded-xl border border-border bg-card shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-border/40 pb-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-purple-500" />
              <span className="font-bold text-sm">Pace Snapshot</span>
            </div>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-border/20">
              <span className="text-muted-foreground">Your required pace:</span>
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
              <span className="text-muted-foreground">Weeks remaining:</span>
              <span className="font-bold">
                {evaluation.weeks_remaining_after_planned.toFixed(1)} weeks
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-muted-foreground">
                Visits still needed:
              </span>
              <span className="font-bold">{evaluation.visits_remaining}</span>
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
              <ChevronUp className="w-3.5 h-3.5" /> Hide Formatted Decision
              Summary
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" /> View Formatted Decision
              Summary Text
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
  );
};
