// DemoTimeOffPage — demo version of the Time-Off Requests page using mock data.
// Renders the full clinician request flow (Evaluate + Submit) so admins can
// demonstrate exactly what a clinician sees when requesting time off, including
// picking specific appointment slots for a given day.
import { useState, useMemo } from "react";
import { useMockClinicianData } from "@/hooks/useMockClinicianData";
import { TimeOffAssistant } from "@/components/TimeOffAssistant";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sparkles } from "lucide-react";
import { addDays, isMonday, isFriday, format } from "date-fns";
import { getWorkSlotIndices, dayNameMap } from "@/lib/timeOffSlots";

export default function DemoTimeOffPage() {
  const { profile, stats, settings, safeSettings, timeOffContext, isPartTime } =
    useMockClinicianData();

  const [demoSeed, setDemoSeed] = useState(0);

  // Build a sample pre-selection: next Monday (all slots) + next Friday (2 slots).
  const sampleDates = useMemo(() => {
    const findNext = (pred: (d: Date) => boolean): Date => {
      let d = addDays(new Date(), 1);
      while (!pred(d)) d = addDays(d, 1);
      return d;
    };
    const monday = findNext(isMonday);
    const friday = findNext(isFriday);
    const mondaySlots = getWorkSlotIndices(
      profile.daySchedule,
      dayNameMap[monday.getDay()],
    );
    const fridaySlots = getWorkSlotIndices(
      profile.daySchedule,
      dayNameMap[friday.getDay()],
    ).slice(0, 2); // just the first two slots
    return [
      { date: format(monday, "yyyy-MM-dd"), selectedSlots: mondaySlots },
      { date: format(friday, "yyyy-MM-dd"), selectedSlots: fridaySlots },
    ];
  }, [profile.daySchedule]);

  if (!profile || !stats || !timeOffContext) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        No clinician profile found.
      </div>
    );
  }

  const loadSampleRequest = () => {
    setDemoSeed((s) => s + 1);
    toast.info("Sample request loaded", {
      description:
        "A Monday and Friday have been pre-selected with specific slots. Click a slot chip to toggle it on/off.",
    });
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/20 p-3 flex items-center gap-2">
        <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
          DEMO
        </span>
        <span className="text-xs text-muted-foreground">
          This shows exactly what a clinician sees when requesting time off.
          Submissions are simulated — no request is actually sent.
        </span>
      </div>

      <div>
        <h1 className="text-2xl font-bold tracking-tight">Time-Off Requests</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Select specific dates off — only your scheduled work days are
          selectable
        </p>
      </div>

      <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 space-y-3">
        <div className="flex items-start gap-2">
          <Sparkles className="w-4 h-4 text-primary shrink-0 mt-0.5" />
          <div className="text-sm space-y-1.5">
            <p className="font-semibold">How slot-based time off works</p>
            <ol className="list-decimal list-inside text-muted-foreground space-y-0.5 text-xs">
              <li>
                Click a work day on the calendar — all appointment slots are
                pre-selected
              </li>
              <li>
                Click individual slot chips (9 AM, 10 AM, etc.) to toggle them
                on/off
              </li>
              <li>
                Each selected slot = 1 clinical hour deducted from the PTO
                balance
              </li>
              <li>
                Click "Evaluate Request" to see the balance impact, or "Submit"
                to send it
              </li>
            </ol>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-2"
          onClick={loadSampleRequest}
        >
          <Sparkles className="w-3.5 h-3.5" /> Load sample request
        </Button>
      </div>

      <TimeOffAssistant
        key={demoSeed}
        context={timeOffContext}
        workingDays={profile.workingDays}
        isPartTime={isPartTime}
        daySchedule={profile.daySchedule}
        holidays={settings.holidays || []}
        timeOffTaken={profile.timeOffTaken || []}
        isAdminView={false}
        initialSelectedDates={demoSeed > 0 ? sampleDates : undefined}
        onSubmitRequest={async (dates, source, reason) => {
          const totalHours = dates.reduce((sum, d) => sum + (d.slots || 0), 0);
          toast.success("Time-off request submitted (demo)", {
            description: `${dates.length} day(s) · ${totalHours} clinical hr(s) requested as ${source}${
              reason ? ` — "${reason}"` : ""
            }. Pending admin review.`,
          });
        }}
      />
    </div>
  );
}
