// DemoTimeOffPage — demo version of the Time-Off Requests page using mock data.
import { useMockClinicianData } from "@/hooks/useMockClinicianData";
import { TimeOffAssistant } from "@/components/TimeOffAssistant";

export default function DemoTimeOffPage() {
  const { profile, stats, settings, safeSettings, timeOffContext, isPartTime } =
    useMockClinicianData();

  if (!profile || !stats || !timeOffContext) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        No clinician profile found.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Time-Off Requests</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Select specific dates off — only your scheduled work days are
          selectable (demo — requests are not submitted)
        </p>
      </div>

      <TimeOffAssistant
        context={timeOffContext}
        workingDays={profile.workingDays}
        isPartTime={isPartTime}
        daySchedule={profile.daySchedule}
        holidays={settings.holidays || []}
        timeOffTaken={profile.timeOffTaken || []}
        isAdminView={true}
      />
    </div>
  );
}
