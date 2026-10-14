// BalanceBanner — the "Your Blended PTO Balance" card grid shown in the
// Time Off Request Assistant. Extracted into its own module so the parent
// file stays manageable. Shows six cards: Carried Over, PTO Relief, Clinical
// Hours Accrued, Pace Impact, Time Off Taken, and Available Balance.
import React from "react";
import {
  Clock,
  Sparkles,
  Award,
  CalendarDays,
  HeartHandshake,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type {
  TimeOffEvaluationResult,
  TimeOffContext,
} from "@/lib/timeOffCalculator";

interface Props {
  previewResult: TimeOffEvaluationResult;
  context: TimeOffContext;
  timeOffTakenCount: number;
  balancePercent: number;
}

export const BalanceBanner: React.FC<Props> = ({
  previewResult,
  context,
  timeOffTakenCount,
  balancePercent,
}) => {
  return (
    <div
      id="pto-balance"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 scroll-mt-24"
    >
      {/* Carried Over (from previous fiscal year) */}
      <div className="p-3.5 rounded-xl border border-border bg-card shadow-sm flex flex-col justify-between">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-indigo-500" /> Carried Over
          </span>
          <Badge
            variant="outline"
            className={cn(
              "text-[10px] px-1.5 py-0",
              previewResult.carryover_hours > 0
                ? "bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/30"
                : "bg-muted text-muted-foreground",
            )}
          >
            {new Date().getFullYear() - 1}
          </Badge>
        </div>
        <div className="mt-1">
          <div className="text-xl font-bold text-foreground">
            {previewResult.carryover_hours > 0 ? "+" : ""}
            {previewResult.carryover_hours.toFixed(1)}{" "}
            <span className="text-xs font-normal text-muted-foreground">
              hrs
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            PTO balance carried from last year
          </p>
        </div>
      </div>

      {/* PTO Relief (admin-granted) */}
      <div className="p-3.5 rounded-xl border border-border bg-card shadow-sm flex flex-col justify-between">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
            <HeartHandshake className="w-3.5 h-3.5 text-primary" /> PTO Relief
          </span>
          <Badge
            variant="outline"
            className={cn(
              "text-[10px] px-1.5 py-0",
              previewResult.pto_relief_hours > 0
                ? "bg-primary/10 text-primary border-primary/30"
                : "bg-muted text-muted-foreground",
            )}
          >
            Admin
          </Badge>
        </div>
        <div className="mt-1">
          <div className="text-xl font-bold text-foreground">
            {previewResult.pto_relief_hours > 0 ? "+" : ""}
            {previewResult.pto_relief_hours.toFixed(1)}{" "}
            <span className="text-xs font-normal text-muted-foreground">
              hrs
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Admin-granted relief hours
          </p>
        </div>
      </div>

      {/* Clinical Hours Accrued */}
      <div className="p-3.5 rounded-xl border border-border bg-card shadow-sm flex flex-col justify-between">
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
            Based on {previewResult.clinical_hours_ytd.toFixed(1)} clinical
            hours (1 hr per 10 worked)
          </p>
        </div>
      </div>

      {/* Pace Impact */}
      <div className="p-3.5 rounded-xl border border-border bg-card shadow-sm flex flex-col justify-between">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-purple-500" /> Pace Impact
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
      <div className="p-3.5 rounded-xl border border-border bg-card shadow-sm flex flex-col justify-between">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
            <CalendarDays className="w-3.5 h-3.5 text-amber-500" /> Time Off
            Taken
          </span>
          <Badge
            variant="outline"
            className="text-[10px] px-1.5 py-0 bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30"
          >
            {timeOffTakenCount} day{timeOffTakenCount !== 1 ? "s" : ""}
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
      <div className="p-3.5 rounded-xl border border-border bg-card shadow-sm flex flex-col justify-between">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-emerald-500" /> Available Balance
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
            Carryover + relief + accrued + pace impact − time off taken
          </p>
        </div>
        <Progress value={balancePercent} className="h-1.5 mt-2.5 bg-muted" />
      </div>
    </div>
  );
};
