// DemoTimeOffPage — demo version of the Time-Off Requests page using mock data.
// Renders the full clinician request flow (Evaluate + Submit) so admins can
// demonstrate exactly what a clinician sees when requesting time off.
import { useMockClinicianData } from "@/hooks/useMockClinicianData";
import { TimeOffAssistant } from "@/components/TimeOffAssistant";
import { toast } from "sonner";

export default function DemoTimeOffPage() {
  const {
    profile,
    stats,
    settings,
    safeSettings,
    timeOffContext,
    isPartTime,
  } = useMockClinicianData();

  if (!profile || !stats || !timeOffContext) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        No clinician profile found.
      </div>
    );
  }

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

      <TimeOffAssistant
        context={timeOffContext}
        workingDays={profile.workingDays}
        isPartTime={isPartTime}
        daySchedule={profile.daySchedule}
        holidays={settings.holidays || []}
        timeOffTaken={profile.timeOffTaken || []}
        isAdminView={false}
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
