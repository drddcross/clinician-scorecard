// TimeOffAdminSection — the "Add Previous Time Off (Admin)" block plus the
// "Time Off Already Taken" list. Extracted from TimeOffAssistant to keep the
// parent component focused. Both rely on the slot-based model: each selected
// appointment slot counts as 1 clinical hour.
import React, { useState } from "react";
import { CalendarDays, CalendarPlus, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";
import type { DaySchedule } from "@/lib/calculations";
import { SLOT_TIMES } from "@/lib/calculations";
import {
  dayNameMap,
  getDayAvailability,
  getWorkSlotIndices,
  slotLabel,
} from "@/lib/timeOffSlots";
import type { TimeOffDateEntry } from "@/lib/timeOffTypes";

// Re-export the canonical slot-based time-off entry type so consumers that
// import it from this module (e.g. TimeOffAssistant) keep working.
export type { TimeOffDateEntry } from "@/lib/timeOffTypes";

interface Props {
  timeOffTaken: TimeOffDateEntry[];
  onSaveTimeOffTaken?: (entries: TimeOffDateEntry[]) => void;
  daySchedule?: Record<string, DaySchedule>;
  // When true, renders the admin "Add Previous Time Off" block.
  showAdminAdd: boolean;
}

function entryHours(entry: TimeOffDateEntry): number {
  if (entry.slots != null) return entry.slots;
  return entry.type === "half" ? 0.5 : 1;
}

export const TimeOffAdminSection: React.FC<Props> = ({
  timeOffTaken,
  onSaveTimeOffTaken,
  daySchedule,
  showAdminAdd,
}) => {
  const [adminDate, setAdminDate] = useState<string>("");
  const [adminSlots, setAdminSlots] = useState<number[]>([]);
  const [adminSource, setAdminSource] = useState<
    "PLAWA" | "Employer PTO" | "Unpaid"
  >("PLAWA");

  // Group taken time off by month for display.
  const timeOffByMonth = (() => {
    const groups: Record<string, TimeOffDateEntry[]> = {};
    for (const entry of timeOffTaken) {
      const monthKey = format(parseISO(entry.date), "MMMM yyyy");
      if (!groups[monthKey]) groups[monthKey] = [];
      groups[monthKey].push(entry);
    }
    return groups;
  })();

  const adminDayName = adminDate
    ? dayNameMap[new Date(adminDate + "T00:00:00").getDay()]
    : "";
  const adminWorkIndices = adminDate
    ? getWorkSlotIndices(daySchedule, adminDayName)
    : [];

  const handleAdd = () => {
    if (!adminDate || adminSlots.length === 0) return;
    if (timeOffTaken.some((t) => t.date === adminDate)) return;
    const newEntry: TimeOffDateEntry = {
      date: adminDate,
      type: adminSlots.length === 1 ? "half" : "full",
      source: adminSource,
      slots: adminSlots.length,
      slotTimes: adminSlots.map(slotLabel),
    };
    const updated = [...timeOffTaken, newEntry].sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    if (onSaveTimeOffTaken) onSaveTimeOffTaken(updated);
    setAdminDate("");
    setAdminSlots([]);
  };

  const handleRemove = (dateStr: string) => {
    const updated = timeOffTaken.filter((t) => t.date !== dateStr);
    if (onSaveTimeOffTaken) onSaveTimeOffTaken(updated);
  };

  return (
    <>
      {/* TIME OFF ALREADY TAKEN THIS YEAR */}
      {timeOffTaken.length > 0 && (
        <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-muted-foreground" />
            <span className="text-sm font-semibold">
              Time Off Already Taken This Year
            </span>
            <Badge variant="secondary" className="text-xs">
              {timeOffTaken.reduce((sum, t) => sum + entryHours(t), 0)} hr
              {timeOffTaken.length !== 1 ? "s" : ""}
            </Badge>
          </div>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {Object.entries(timeOffByMonth).map(([month, entries]) => (
              <div key={month}>
                <p className="text-xs font-medium text-muted-foreground mb-1">
                  {month}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {entries
                    .sort((a, b) => a.date.localeCompare(b.date))
                    .map((entry) => (
                      <Badge
                        key={entry.date}
                        variant="outline"
                        className={cn(
                          "text-xs px-2 py-1",
                          entry.source === "PLAWA" &&
                            "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30",
                          entry.source === "Employer PTO" &&
                            "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
                          entry.source === "Unpaid" &&
                            "bg-muted text-muted-foreground",
                        )}
                        title={
                          entry.slotTimes
                            ? entry.slotTimes.join(", ")
                            : undefined
                        }
                      >
                        {format(parseISO(entry.date), "MMM d")} (
                        {entryHours(entry)}h)
                        <span className="ml-1 opacity-60">
                          · {entry.source}
                        </span>
                      </Badge>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ADMIN: ADD PREVIOUS TIME OFF */}
      {showAdminAdd && onSaveTimeOffTaken && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <CalendarPlus className="w-4 h-4 text-amber-600" />
            <span className="text-sm font-semibold">
              Add Previous Time Off (Admin)
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Record time off that was already taken this fiscal year. Pick a
            date, then select the appointment slots that were taken off — each
            slot counts as 1 clinical hour.
          </p>
          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row gap-2 items-end">
              <div className="space-y-1.5 flex-1">
                <Label className="text-xs">Date</Label>
                <Input
                  type="date"
                  value={adminDate}
                  onChange={(e) => {
                    setAdminDate(e.target.value);
                    setAdminSlots([]);
                  }}
                  className="bg-background h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Source</Label>
                <select
                  className="flex h-9 rounded-md border border-input bg-background px-3 text-sm"
                  value={adminSource}
                  onChange={(e) =>
                    setAdminSource(
                      e.target.value as "PLAWA" | "Employer PTO" | "Unpaid",
                    )
                  }
                >
                  <option value="PLAWA">PLAWA</option>
                  <option value="Employer PTO">Employer PTO</option>
                  <option value="Unpaid">Unpaid</option>
                </select>
              </div>
              <Button
                type="button"
                size="sm"
                className="h-9"
                disabled={!adminDate || adminSlots.length === 0}
                onClick={handleAdd}
              >
                <Plus className="w-4 w-4 mr-1" /> Add ({adminSlots.length}h)
              </Button>
            </div>

            {adminDate && adminWorkIndices.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <Label className="text-xs">
                  Appointment slots on this day (select the ones taken off):
                </Label>
                <div className="flex flex-wrap gap-1.5">
                  {adminWorkIndices.map((i) => {
                    const active = adminSlots.includes(i);
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() =>
                          setAdminSlots((prev) =>
                            prev.includes(i)
                              ? prev.filter((s) => s !== i)
                              : [...prev, i].sort((a, b) => a - b),
                          )
                        }
                        className={cn(
                          "text-xs px-2 py-1 rounded border transition-colors",
                          active
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background border-input hover:bg-accent",
                        )}
                      >
                        {SLOT_TIMES[i]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {adminDate && adminWorkIndices.length === 0 && (
              <p className="text-xs text-muted-foreground">
                This date has no appointment slots scheduled.
              </p>
            )}
          </div>

          {timeOffTaken.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-amber-500/20">
              <p className="text-xs font-medium text-muted-foreground">
                Recorded time off ({timeOffTaken.length}):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {timeOffTaken
                  .sort((a, b) => a.date.localeCompare(b.date))
                  .map((entry) => (
                    <Badge
                      key={entry.date}
                      variant="outline"
                      className={cn(
                        "text-xs px-2 py-1 gap-1",
                        entry.source === "PLAWA" &&
                          "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30",
                        entry.source === "Employer PTO" &&
                          "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
                        entry.source === "Unpaid" &&
                          "bg-muted text-muted-foreground",
                      )}
                    >
                      {format(parseISO(entry.date), "MMM d, yyyy")} (
                      {entryHours(entry)}h)
                      <span className="opacity-60">· {entry.source}</span>
                      <button
                        type="button"
                        className="ml-1 hover:text-destructive"
                        onClick={() => handleRemove(entry.date)}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </Badge>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};
