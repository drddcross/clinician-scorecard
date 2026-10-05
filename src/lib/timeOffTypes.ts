// timeOffTypes — canonical time-off entry type + hours helper.
// Extracted into its own module so the slot-based model (each appointment
// slot = 1 clinical hour) is defined in one place shared by the hooks, the
// admin section, and the calculator. Kept structurally compatible with the
// minimal TimeOffDateEntry still referenced inside calculations.ts.
export interface TimeOffDateEntry {
  date: string; // YYYY-MM-DD
  type: "full" | "half";
  source: "PLAWA" | "Employer PTO" | "Unpaid";
  slots?: number; // slot-based: number of appointment slots taken off (1 slot = 1 hr)
  slotTimes?: string[]; // human-readable labels of the slots taken off
}

// Hours of time off represented by a single entry. When slot-based data is
// present (entry.slots), each slot counts as 1 clinical hour. Otherwise fall
// back to the legacy day-based model (half = hoursPerDay/2, full = hoursPerDay).
export function entryTimeOffHours(
  entry: TimeOffDateEntry,
  hoursPerDay: number,
): number {
  if (entry.slots != null) return entry.slots;
  return entry.type === "half" ? hoursPerDay / 2 : hoursPerDay;
}
