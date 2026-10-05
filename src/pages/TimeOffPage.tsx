// TimeOffPage — independent page for the Time Off Request Assistant.
import { useClinicianData } from "@/hooks/useClinicianData";
import { TimeOffAssistant } from "@/components/TimeOffAssistant";

export default function TimeOffPage() {
  const {
    profile,
    stats,
    loading,
    settings,
    safeSettings,
    timeOffContext,
    effectiveRole,
    isPartTime,
    saveTimeOffTaken,
    submitTimeOffRequest,
  } = useClinicianData();

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!profile || !stats || !timeOffContext) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        No clinician profile found.
      </div>
    );
  }

  // Respect the admin's time-off-enabled toggle for non-admins.
  if (settings.timeOffEnabled !== true && effectiveRole !== "Admin") {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        Time-off requests are currently disabled.
      </div>
    );
  }

  return (
    <div className="space-y-6">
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
        isAdminView={effectiveRole === "Admin"}
        onSubmitRequest={
          effectiveRole !== "Admin" && settings.timeOffEnabled === true
            ? async (dates, source, reason) => {
                await submitTimeOffRequest(dates, source, reason);
                const { toast } = await import("sonner");
                toast.success("Time-off request submitted", {
                  description: `${dates.length} day(s) requested — pending admin review`,
                });
              }
            : undefined
        }
        onSaveTimeOffTaken={
          effectiveRole === "Admin"
            ? async (entries) => saveTimeOffTaken(entries)
            : undefined
        }
      />
    </div>
  );
}
