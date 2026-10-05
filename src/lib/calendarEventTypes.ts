// Shared types for calendar events.
export type RecurrenceRule = "none" | "weekly" | "biweekly" | "monthly";

export interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  date: string; // YYYY-MM-DD (start date)
  endDate?: string; // YYYY-MM-DD (optional end date for multi-day events)
  allDay: boolean;
  startTime?: string; // "HH:mm" 24h
  endTime?: string; // "HH:mm" 24h
  category: "meeting" | "training" | "holiday" | "deadline" | "other";
  createdBy?: string;
  recurrence?: RecurrenceRule; // repeating pattern (admin-set)
  recurrenceEndDate?: string; // YYYY-MM-DD (when the recurrence stops)
}

export const RECURRENCE_LABELS: Record<RecurrenceRule, string> = {
  none: "Does not repeat",
  weekly: "Weekly",
  biweekly: "Biweekly (every 2 weeks)",
  monthly: "Monthly",
};

export const CATEGORY_STYLES: Record<
  CalendarEvent["category"],
  { dot: string; bg: string; text: string; label: string }
> = {
  meeting: {
    dot: "bg-blue-500",
    bg: "bg-blue-50 border-blue-200",
    text: "text-blue-700",
    label: "Meeting",
  },
  training: {
    dot: "bg-purple-500",
    bg: "bg-purple-50 border-purple-200",
    text: "text-purple-700",
    label: "Training",
  },
  holiday: {
    dot: "bg-red-500",
    bg: "bg-red-50 border-red-200",
    text: "text-red-700",
    label: "Holiday",
  },
  deadline: {
    dot: "bg-amber-500",
    bg: "bg-amber-50 border-amber-200",
    text: "text-amber-700",
    label: "Deadline",
  },
  other: {
    dot: "bg-emerald-500",
    bg: "bg-emerald-50 border-emerald-200",
    text: "text-emerald-700",
    label: "Other",
  },
};

export const DAY_NAMES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];
export const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
