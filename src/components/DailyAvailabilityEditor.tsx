// DailyAvailabilityEditor — lets admins set per-hour availability for each working day.
// 11 one-hour slots from 9am to 8pm. Each slot: appointment, break, off, or blocked.
// Days run horizontally (columns), times run vertically (rows).
import { DaySchedule, SlotType } from "@/lib/calculations";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const SLOT_TIMES = [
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

const SLOT_TYPES: { value: SlotType; label: string; color: string }[] = [
  {
    value: "appointment",
    label: "Appt",
    color: "bg-green-100 text-green-700 border-green-300",
  },
  {
    value: "break",
    label: "Break",
    color: "bg-blue-100 text-blue-700 border-blue-300",
  },
  {
    value: "off",
    label: "Off",
    color: "bg-gray-100 text-gray-500 border-gray-300",
  },
  {
    value: "blocked",
    label: "Block",
    color: "bg-red-100 text-red-700 border-red-300",
  },
  {
    value: "admin",
    label: "Admin",
    color: "bg-purple-100 text-purple-700 border-purple-300",
  },
  {
    value: "office-hours",
    label: "Office",
    color: "bg-amber-100 text-amber-700 border-amber-300",
  },
];

const DEFAULT_AVAILABILITY: SlotType[] = Array(11).fill("off");

function getNextSlotType(current: SlotType): SlotType {
  const order: SlotType[] = [
    "appointment",
    "break",
    "off",
    "blocked",
    "admin",
    "office-hours",
  ];
  const idx = order.indexOf(current);
  return order[(idx + 1) % order.length];
}

function getSlotStyle(type: SlotType): string {
  const found = SLOT_TYPES.find((s) => s.value === type);
  return found ? found.color : SLOT_TYPES[0].color;
}

function getSlotLabel(type: SlotType): string {
  const found = SLOT_TYPES.find((s) => s.value === type);
  return found ? found.label : "Appt";
}

// Ensure a day's schedule has an availability array; create one if missing.
function ensureDaySchedule(
  daySchedule: Record<string, DaySchedule> | undefined,
  day: string,
  workingDays: Record<string, boolean> | undefined,
): { schedule: Record<string, DaySchedule>; daySched: DaySchedule } {
  const existing = daySchedule?.[day];
  const base = {
    slots: existing?.slots ?? 8,
    biweekly: existing?.biweekly ?? false,
    availability:
      existing?.availability && existing.availability.length === 11
        ? existing.availability
        : (Array(11).fill("off") as SlotType[]),
  };
  const schedule = { ...(daySchedule || {}), [day]: base };
  return { schedule, daySched: base };
}

export function DailyAvailabilityEditor({
  daySchedule,
  onChange,
  workingDays,
}: {
  daySchedule: Record<string, DaySchedule> | undefined;
  onChange: (schedule: Record<string, DaySchedule>) => void;
  workingDays?: Record<string, boolean>;
}) {
  const days = [
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
  ];

  // Only show days the clinician works (if workingDays provided)
  const visibleDays = workingDays
    ? days.filter((d) => workingDays[d] === true)
    : days;

  const updateSlot = (day: string, slotIndex: number) => {
    const { schedule, daySched } = ensureDaySchedule(
      daySchedule,
      day,
      workingDays,
    );
    const newAvail = [...daySched.availability!];
    newAvail[slotIndex] = getNextSlotType(newAvail[slotIndex]);
    onChange({
      ...schedule,
      [day]: { ...daySched, availability: newAvail },
    });
  };

  const setAllSlots = (day: string, type: SlotType) => {
    const { schedule, daySched } = ensureDaySchedule(
      daySchedule,
      day,
      workingDays,
    );
    onChange({
      ...schedule,
      [day]: { ...daySched, availability: Array(11).fill(type) },
    });
  };

  if (visibleDays.length === 0) {
    return (
      <p className="text-xs text-muted-foreground italic">
        No working days selected. Check the working days above to enable hourly
        availability.
      </p>
    );
  }

  return (
    <div className="space-y-3 w-full">
      {/* Legend */}
      <div className="flex flex-wrap gap-2 items-center">
        <span className="text-xs font-medium text-muted-foreground mr-1">
          Legend:
        </span>
        {SLOT_TYPES.map((s) => (
          <span
            key={s.value}
            className={cn("text-xs px-2 py-0.5 rounded border", s.color)}
          >
            {s.label}
          </span>
        ))}
        <span className="text-xs text-muted-foreground ml-2">
          Click a slot to cycle through types
        </span>
      </div>

      {/* Grid: days as columns (horizontal), times as rows (vertical) */}
      <div className="overflow-x-auto w-full">
        <div className="min-w-[500px]">
          {/* Day header row */}
          <div className="flex items-stretch gap-1 mb-1">
            <div className="w-14 shrink-0" />
            {visibleDays.map((day) => (
              <div
                key={day}
                className="flex-1 flex flex-col items-center gap-0.5 min-w-0"
              >
                <span className="text-xs font-medium capitalize">
                  {day.slice(0, 3)}
                </span>
                <div className="flex gap-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-5 px-1 text-[9px] text-green-600"
                    onClick={() => setAllSlots(day, "appointment")}
                    title="Set all to appointment"
                  >
                    All
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-5 px-1 text-[9px] text-gray-500"
                    onClick={() => setAllSlots(day, "off")}
                    title="Set all to off"
                  >
                    Off
                  </Button>
                </div>
              </div>
            ))}
          </div>

          {/* One row per time slot */}
          {SLOT_TIMES.map((time, slotIndex) => (
            <div key={slotIndex} className="flex items-center gap-1 mb-1">
              {/* Time label on the left */}
              <div className="w-14 shrink-0 text-right pr-1">
                <span className="text-[10px] font-medium text-muted-foreground">
                  {time}
                </span>
              </div>

              {/* One cell per working day */}
              {visibleDays.map((day) => {
                const sched = daySchedule?.[day];
                const availability =
                  sched?.availability && sched.availability.length === 11
                    ? sched.availability
                    : DEFAULT_AVAILABILITY;
                const slotType = availability[slotIndex];

                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => updateSlot(day, slotIndex)}
                    className={cn(
                      "flex-1 h-9 min-w-0 rounded border text-[9px] font-medium transition-colors hover:opacity-80",
                      getSlotStyle(slotType),
                    )}
                    title={`${day} ${time} — ${getSlotLabel(slotType)}`}
                  >
                    {getSlotLabel(slotType)}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
