// timeOffSlots — helpers for the slot-based time-off model.
// Each "work slot" is one clinical hour. Only "appointment" slots are eligible
// to be taken off (per the user's requirement). Slot indices map to the
// 11 one-hour slots from 9 AM to 8 PM defined by SLOT_TIMES in calculations.ts.
import { DaySchedule, SlotType, SLOT_TIMES } from "@/lib/calculations";

export const dayNameMap: Record<number, string> = {
  0: "sunday",
  1: "monday",
  2: "tuesday",
  3: "wednesday",
  4: "thursday",
  5: "friday",
  6: "saturday",
};

// The work-slot types eligible to be taken off. Per the user, only
// "appointment" slots are clinical hours and therefore time-off eligible.
const WORK_SLOT_TYPES: SlotType[] = ["appointment"];

export function getDayAvailability(
  daySchedule: Record<string, DaySchedule> | undefined,
  dayName: string,
): SlotType[] {
  const sched = daySchedule?.[dayName];
  return sched?.availability && sched.availability.length === 11
    ? sched.availability
    : (Array(11).fill("off") as SlotType[]);
}

// Indices of the work (appointment) slots for a given day.
export function getWorkSlotIndices(
  daySchedule: Record<string, DaySchedule> | undefined,
  dayName: string,
): number[] {
  const avail = getDayAvailability(daySchedule, dayName);
  const indices: number[] = [];
  avail.forEach((slot, i) => {
    if (WORK_SLOT_TYPES.includes(slot)) indices.push(i);
  });
  return indices;
}

export function slotLabel(index: number): string {
  return SLOT_TIMES[index] || `${index}:00`;
}

export function slotLabels(indices: number[]): string[] {
  return indices.map(slotLabel);
}
