// DemoWeeklyHoursPage — demo version of the Weekly Hours page using mock data.
import { useMockClinicianData } from "@/hooks/useMockClinicianData";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function DemoWeeklyHoursPage() {
  const { profile, stats } = useMockClinicianData();

  const SLOT_LABELS = [
    "9 AM",
    "10 AM",
    "11 AM",
    "12 PM",
    "1 PM",
    "2 PM",
    "3 PM",
    "4 PM",
    "5 PM",
    "6 PM",
    "7 PM",
  ];
  const SLOT_STYLE: Record<string, string> = {
    appointment: "bg-green-100 text-green-700 border-green-300",
    break: "bg-blue-100 text-blue-700 border-blue-300",
    off: "bg-gray-100 text-gray-500 border-gray-300",
    blocked: "bg-red-100 text-red-700 border-red-300",
    admin: "bg-purple-100 text-purple-700 border-purple-300",
    "office-hours": "bg-amber-100 text-amber-700 border-amber-300",
  };
  const SLOT_SHORT: Record<string, string> = {
    appointment: "Appt",
    break: "Break",
    off: "Off",
    blocked: "Block",
    admin: "Admin",
    "office-hours": "Office",
  };
  const days = [
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Weekly Hours & Availability
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Hour-by-hour designation for each working day (9 AM – 8 PM)
        </p>
      </div>

      <Card>
        <CardContent className="pt-6">
          {(() => {
            const workingDays = days.filter((d) => profile.workingDays?.[d]);
            const hasAnyAvailability = workingDays.some((d) => {
              const av = profile.daySchedule?.[d]?.availability;
              return av && av.length === 11;
            });
            if (!hasAnyAvailability) {
              return (
                <p className="text-xs text-muted-foreground italic">
                  Hourly availability not yet configured.
                </p>
              );
            }
            return (
              <div className="overflow-x-auto w-full">
                <div className="min-w-[500px] space-y-1">
                  <div className="flex flex-wrap gap-2 items-center mb-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      Legend:
                    </span>
                    {Object.entries(SLOT_SHORT).map(([val, label]) => (
                      <span
                        key={val}
                        className={cn(
                          "text-xs px-2 py-0.5 rounded border",
                          SLOT_STYLE[val],
                        )}
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-stretch gap-1">
                    <div className="w-14 shrink-0" />
                    {workingDays.map((day) => {
                      const sched = profile.daySchedule?.[day];
                      const av =
                        sched?.availability && sched.availability.length === 11
                          ? sched.availability
                          : Array(11).fill("off");
                      const apptCount = av.filter(
                        (s: string) => s === "appointment",
                      ).length;
                      return (
                        <div
                          key={day}
                          className="flex-1 flex flex-col items-center min-w-0"
                        >
                          <p className="text-xs font-medium capitalize">
                            {day.slice(0, 3)}
                          </p>
                          <p className="text-[9px] text-muted-foreground">
                            {apptCount} appt
                          </p>
                        </div>
                      );
                    })}
                  </div>
                  {SLOT_LABELS.map((time, slotIndex) => (
                    <div key={slotIndex} className="flex items-center gap-1">
                      <div className="w-14 shrink-0 text-right pr-1">
                        <p className="text-[10px] font-medium text-muted-foreground">
                          {time}
                        </p>
                      </div>
                      {workingDays.map((day) => {
                        const sched = profile.daySchedule?.[day];
                        const availability =
                          sched?.availability &&
                          sched.availability.length === 11
                            ? sched.availability
                            : Array(11).fill("off");
                        const slotType = availability[slotIndex] || "off";
                        return (
                          <div
                            key={day}
                            className={cn(
                              "flex-1 h-9 min-w-0 rounded border text-[9px] font-medium flex items-center justify-center",
                              SLOT_STYLE[slotType] || SLOT_STYLE.off,
                            )}
                            title={`${day} ${time} — ${SLOT_SHORT[slotType] || "Off"}`}
                          >
                            {SLOT_SHORT[slotType] || "Off"}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
          <div className="flex justify-between items-center mt-4 p-3 bg-muted/50 rounded-lg">
            <span className="font-medium">Total Weekly Appointment Slots</span>
            <span className="text-xl font-bold">{stats.weeklySlots ?? 0}</span>
          </div>
          <div className="flex justify-between items-center mt-2 p-3 bg-muted/50 rounded-lg">
            <span className="font-medium">Slots Remaining (FY)</span>
            <span className="text-xl font-bold">
              {stats.slotsRemaining ?? 0}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
