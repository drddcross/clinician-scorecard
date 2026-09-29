// Helper: compute report date range (start + end ISO) from the upload selection.
// "last"  → previous month, 1st through last day (inclusive)
// "this"  → current month, 1st through last day (inclusive)
// "custom" → user-provided start/end dates

export type DateRangeType = "last" | "this" | "custom";

export interface ComputedReportDates {
  month: number; // 0-indexed
  year: number;
  reportStartDate?: string; // YYYY-MM-DD
  reportEndDate?: string; // YYYY-MM-DD
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function toIso(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Returns the last calendar day (inclusive) of the month containing `date`.
 */
export function lastDayOfMonth(year: number, month: number): Date {
  return new Date(year, month + 1, 0);
}

/**
 * Compute month, year, start, and end ISO dates from the upload date-range
 * selection. Both "last" and "this" span the full month, 1st through the
 * last day (inclusive).
 */
export function computeReportDates(
  range: DateRangeType,
  fallbackMonth: number,
  fallbackYear: number,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date(),
): ComputedReportDates {
  let m = fallbackMonth;
  let y = fallbackYear;
  let startIso: string | undefined;
  let endIso: string | undefined;

  if (range === "last") {
    const ref = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    m = ref.getMonth();
    y = ref.getFullYear();
    const last = lastDayOfMonth(y, m);
    startIso = `${y}-${pad(m + 1)}-01`;
    endIso = toIso(last);
  } else if (range === "this") {
    m = now.getMonth();
    y = now.getFullYear();
    const last = lastDayOfMonth(y, m);
    startIso = `${y}-${pad(m + 1)}-01`;
    endIso = toIso(last);
  } else {
    // custom
    if (customStart) {
      startIso = customStart;
      const s = new Date(customStart);
      if (!isNaN(s.getTime())) {
        m = s.getMonth();
        y = s.getFullYear();
      }
    }
    if (customEnd) {
      endIso = customEnd;
    }
  }

  return {
    month: m,
    year: y,
    reportStartDate: startIso,
    reportEndDate: endIso,
  };
}

/**
 * Human-readable label for the report date range shown in the upload dialog.
 * Shows the full start–end span and notes that the last day is included.
 */
export function reportRangeLabel(
  range: DateRangeType,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date(),
): { text: string; note?: string } {
  const fmt = (d: Date) =>
    d.toLocaleString("default", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

  if (range === "last" || range === "this") {
    const ref =
      range === "last"
        ? new Date(now.getFullYear(), now.getMonth() - 1, 1)
        : new Date(now.getFullYear(), now.getMonth(), 1);
    const last = lastDayOfMonth(ref.getFullYear(), ref.getMonth());
    return {
      text: `${fmt(new Date(ref.getFullYear(), ref.getMonth(), 1))} – ${fmt(last)}`,
      note: `includes last day of ${ref.toLocaleString("default", { month: "long" })}`,
    };
  }

  // custom
  const parts: string[] = [];
  if (customStart) {
    const s = new Date(customStart);
    if (!isNaN(s.getTime())) parts.push(fmt(s));
  }
  if (customEnd) {
    const e = new Date(customEnd);
    if (!isNaN(e.getTime())) parts.push(fmt(e));
  }
  return { text: parts.join(" – ") };
}
