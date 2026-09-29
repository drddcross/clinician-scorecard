import { format } from "date-fns";

interface AsOfDateProps {
  reportEndDate: Date | null;
  currentDate?: Date;
}

/**
 * Shows the "As of" date — the exact date from which remaining weeks
 * are calculated. This mirrors the logic used by getWeeksRemaining:
 *   1. Use the latest attendance report's end date if available
 *   2. Otherwise use the last day of the previous month
 *   3. Clamp to today (as-of date can never be later than now)
 */
export function AsOfDate({
  reportEndDate,
  currentDate = new Date(),
}: AsOfDateProps) {
  let asOf: Date;
  if (reportEndDate && !isNaN(reportEndDate.getTime())) {
    asOf = new Date(reportEndDate);
  } else {
    asOf = new Date(currentDate.getFullYear(), currentDate.getMonth(), 0);
  }
  const realNow = new Date();
  if (asOf.getTime() > realNow.getTime()) {
    asOf = new Date(realNow);
  }
  return (
    <p className="text-xs text-muted-foreground mt-1">
      <span className="font-medium">As of:</span>{" "}
      {isNaN(asOf.getTime()) ? "N/A" : format(asOf, "MMMM d, yyyy")}
    </p>
  );
}
