// StatusPaceCard — merges "Current Status" and "Pace Needed" into one card.
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  UserMinus,
} from "lucide-react";
import { format } from "date-fns";
import type { ClinicianProfile, MonthlyVisitLog } from "@/lib/calculations";
import {
  getProrationStartDate,
  type getClinicianStats,
} from "@/lib/calculations";
import { avgVisitsPerWeek } from "@/lib/avgVisits";
import {
  computePaceProjection,
  type PaceProjection,
} from "@/lib/paceProjection";

interface StatusPaceCardProps {
  profile: ClinicianProfile;
  stats: ReturnType<typeof getClinicianStats>;
  isPartTime: boolean;
  clinicianLogs: MonthlyVisitLog[];
  fyBounds: { name: string; startDate: Date; endDate: Date };
  reportEndDate?: Date | null;
  settings?: any;
  currentDate?: Date;
}

export function StatusPaceCard({
  profile,
  stats,
  isPartTime,
  clinicianLogs,
  fyBounds,
  reportEndDate,
  settings,
  currentDate,
}: StatusPaceCardProps) {
  const [avgRange, setAvgRange] = useState<"full-year" | "since-rampup">(
    "full-year",
  );

  // getStatusBadge derives status from the NEW pace projection (computed
  // below) so the badge matches the card math. See projectedStatus after pace.

  const getStatusBadge = () => {
    const displayStatus =
      isPartTime && projectedStatus === "Onboarding"
        ? "On Pace"
        : projectedStatus;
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

  const avgVisits = (() => {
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
  })();

  // Weekly visit average based on the selected range.
  // "Since Ramp-Up" is only offered if the clinician actually had a ramp
  // period in this calendar year — i.e. their proration start date falls
  // after the fiscal year start (Jan 1). If proration starts on Jan 1
  // there is no ramp period, so only "Full Year" is shown.
  const rampUpStart = getProrationStartDate(profile, new Date());
  const hasRampPeriod = rampUpStart.getTime() > fyBounds.startDate.getTime();
  const asOfDate = (() => {
    if (reportEndDate && !isNaN(reportEndDate.getTime())) return reportEndDate;
    const now = new Date();
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
    return lastMonthEnd;
  })();
  const avgFullYear = avgVisitsPerWeek(
    clinicianLogs,
    fyBounds.startDate,
    asOfDate,
  );
  const avgSinceRampUp = avgVisitsPerWeek(clinicianLogs, rampUpStart, asOfDate);
  const displayAvg =
    hasRampPeriod && avgRange === "since-rampup" ? avgSinceRampUp : avgFullYear;
  const rampUpLabel = format(rampUpStart, "MMM d, yyyy");

  // Pace is projected through Nov 30 (the 48-week working year). December is
  // a free month — visits still count toward the annual requirement (Dec 31),
  // but the deficit/surplus projection only runs through Nov 30.
  const pace: PaceProjection = (() => {
    if (settings && currentDate) {
      return computePaceProjection(
        profile,
        clinicianLogs,
        currentDate,
        settings,
        reportEndDate ?? null,
      );
    }
    // Fallback (no settings passed): use stats' values directly.
    const requiredPace = (stats.effectiveReq || 0) / 48;
    const paceNeeded = stats.visitsPerWeekNeeded || 0;
    const diffPerWeek = paceNeeded - requiredPace;
    const totalDiff = diffPerWeek * (stats.weeksRemaining || 0);
    return {
      visitsPerWeekNeeded: paceNeeded,
      weeksRemaining: stats.weeksRemaining || 0,
      weeksForPace: stats.weeksRemaining || 0,
      requiredPace,
      diffPerWeek,
      totalDiff,
      isBehind: diffPerWeek > 0,
      isAhead: diffPerWeek < 0,
    };
  })();
  const requiredPace = pace.requiredPace;
  const paceNeeded = pace.visitsPerWeekNeeded;
  const diffPerWeek = pace.diffPerWeek;
  const isBehind = pace.isBehind;
  const isAhead = pace.isAhead;
  const totalDiff = pace.totalDiff;

  // Derive status from the NEW pace projection (Visits per Week Needed ÷
  // Weeks Left through Nov 30) so the badge matches the card math, instead
  // of the legacy getPaceAndStatus calculation.
  const projectedStatus = (() => {
    if (isPartTime) return stats.status; // part-timers keep weekly-pace logic
    if (stats.status === "Inactive") return "Inactive";
    if (stats.status === "Onboarding") return "Onboarding";
    if (pace.visitsPerWeekNeeded <= 0) return "Requirement Met";
    return pace.visitsPerWeekNeeded > pace.requiredPace ? "Behind" : "On Pace";
  })();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Current Status</CardTitle>
        <CardDescription>
          {isPartTime
            ? "Weekly pace tracking (8–16 visits/week)"
            : "Pace tracking against your requirement"}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col items-center justify-center py-2">
          <div className="scale-150">{getStatusBadge()}</div>
          {!isPartTime &&
            projectedStatus !== "Onboarding" &&
            projectedStatus !== "Requirement Met" &&
            projectedStatus !== "Inactive" && (
              <p className="text-sm text-center text-muted-foreground max-w-[250px] mt-4">
                You need to average {paceNeeded.toFixed(1)} visits per week to
                hit your goal.
              </p>
            )}
          {isPartTime && projectedStatus !== "Onboarding" && (
            <p className="text-sm text-center text-muted-foreground max-w-[250px] mt-4">
              {Number(avgVisits) >= 8
                ? `Averaging ${avgVisits} visits/week — meeting the minimum of 8.`
                : `Averaging ${avgVisits} visits/week — need at least 8/week to be on pace.`}
            </p>
          )}
        </div>

        {/* Weekly visit average with toggle */}
        <div className="border-t pt-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-muted-foreground">
              Weekly Visit Average
            </h4>
            {hasRampPeriod ? (
              <div className="inline-flex rounded-lg border bg-muted/40 p-0.5">
                <button
                  type="button"
                  onClick={() => setAvgRange("full-year")}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    avgRange === "full-year"
                      ? "bg-background shadow-sm text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Full Year
                </button>
                <button
                  type="button"
                  onClick={() => setAvgRange("since-rampup")}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    avgRange === "since-rampup"
                      ? "bg-background shadow-sm text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Since Ramp-Up
                </button>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">
                No ramp period this year
              </span>
            )}
          </div>
          <div className="flex justify-between items-center p-2.5 bg-muted/50 rounded-lg">
            <span className="font-medium text-sm">
              {hasRampPeriod && avgRange === "since-rampup"
                ? `Avg / Week (since ${rampUpLabel})`
                : `Avg / Week (since ${format(fyBounds.startDate, "MMM d")})`}
            </span>
            <span className="text-lg font-bold">{displayAvg.toFixed(1)}</span>
          </div>
        </div>

        <div className="border-t pt-4 space-y-3">
          <h4 className="text-sm font-semibold text-muted-foreground">
            {isPartTime ? "Weekly Pace" : "Pace Needed"}
          </h4>
          {isPartTime ? (
            <>
              <div className="flex justify-between items-center p-2.5 bg-muted/50 rounded-lg">
                <span className="font-medium text-sm">Minimum / Week</span>
                <span className="text-lg font-bold text-green-600">8</span>
              </div>
              <div className="flex justify-between items-center p-2.5 bg-muted/50 rounded-lg">
                <span className="font-medium text-sm">Maximum / Week</span>
                <span className="text-lg font-bold text-red-600">16</span>
              </div>
              <div className="flex justify-between items-center p-2.5 bg-muted/50 rounded-lg">
                <span className="font-medium text-sm">Your Average</span>
                <span className="text-lg font-bold">{avgVisits}</span>
              </div>
            </>
          ) : (
            <>
              <div className="flex justify-between items-center p-2.5 bg-muted/50 rounded-lg">
                <span className="font-medium text-sm">
                  Original Pace (Req / 48)
                </span>
                <span className="text-lg font-bold">
                  {requiredPace.toFixed(1)}
                </span>
              </div>
              <div className="flex justify-between items-center p-2.5 bg-muted/50 rounded-lg">
                <span className="font-medium text-sm">
                  Visits per Week Needed
                </span>
                <span className="text-lg font-bold">
                  {paceNeeded.toFixed(1)}
                </span>
              </div>
              <div className="flex justify-between items-center p-2.5 bg-muted/50 rounded-lg">
                <span className="font-medium text-sm">
                  {isBehind
                    ? "Deficit per Week"
                    : isAhead
                      ? "Surplus per Week"
                      : "On Target"}
                </span>
                <span
                  className={`text-lg font-bold ${isBehind ? "text-red-600" : isAhead ? "text-green-600" : "text-muted-foreground"}`}
                >
                  {Math.abs(diffPerWeek).toFixed(1)}
                </span>
              </div>
              <div className="flex justify-between items-center p-2.5 bg-muted/50 rounded-lg">
                <span className="font-medium text-sm">
                  {isBehind
                    ? "Total Deficit (Year)"
                    : isAhead
                      ? "Total Surplus (Year)"
                      : "On Target"}
                </span>
                <span
                  className={`text-lg font-bold ${isBehind ? "text-red-600" : isAhead ? "text-green-600" : "text-muted-foreground"}`}
                >
                  {Math.abs(totalDiff).toFixed(1)}
                </span>
              </div>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
