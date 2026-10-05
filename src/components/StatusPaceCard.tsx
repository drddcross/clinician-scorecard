// StatusPaceCard — merges "Current Status" and "Pace Needed" into one card.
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
import type { getClinicianStats } from "@/lib/calculations";

interface StatusPaceCardProps {
  profile: ClinicianProfile;
  stats: ReturnType<typeof getClinicianStats>;
  isPartTime: boolean;
  clinicianLogs: MonthlyVisitLog[];
  fyBounds: { name: string; startDate: Date; endDate: Date };
  standardRequirement: number;
}

export function StatusPaceCard({
  profile,
  stats,
  isPartTime,
  clinicianLogs,
  fyBounds,
  standardRequirement,
}: StatusPaceCardProps) {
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
            stats.status !== "Onboarding" &&
            stats.status !== "Requirement Met" &&
            stats.status !== "Inactive" && (
              <p className="text-sm text-center text-muted-foreground max-w-[250px] mt-4">
                You need to average{" "}
                {(stats.visitsPerWeekNeeded || 0).toFixed(1)} visits per week to
                hit your goal.
              </p>
            )}
          {isPartTime && stats.status !== "Onboarding" && (
            <p className="text-sm text-center text-muted-foreground max-w-[250px] mt-4">
              {Number(avgVisits) >= 8
                ? `Averaging ${avgVisits} visits/week — meeting the minimum of 8.`
                : `Averaging ${avgVisits} visits/week — need at least 8/week to be on pace.`}
            </p>
          )}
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
                  {(standardRequirement / 48).toFixed(1)}
                </span>
              </div>
              <div className="flex justify-between items-center p-2.5 bg-muted/50 rounded-lg">
                <span className="font-medium text-sm">Visits per Week</span>
                <span className="text-lg font-bold">
                  {(stats.visitsPerWeekNeeded || 0).toFixed(1)}
                </span>
              </div>
              <div className="flex justify-between items-center p-2.5 bg-muted/50 rounded-lg">
                <span className="font-medium text-sm">
                  Visits per Working Day
                </span>
                <span className="text-lg font-bold">
                  {(stats.visitsPerWorkingDayNeeded || 0).toFixed(1)}
                </span>
              </div>
            </>
          )}
          <p className="text-xs text-muted-foreground italic">
            * Working days calculation excludes configured company holidays and
            days you are not scheduled to work.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
