import type { ImportedDocument } from "@/lib/calculations";

/**
 * Determine the date used as the "as of" point for remaining-weeks
 * calculations.
 *
 * It is the latest attendance report's end date — clamped so it can never
 * be later than the date that report was actually uploaded. This prevents a
 * "This Month" report (whose end date is the last day of the current month,
 * which may be in the future) from pushing the as-of date beyond when the
 * data was captured.
 *
 * If no reports exist, returns null.
 */
export function computeLatestReportEndDate(
  imports: ImportedDocument[],
): Date | null {
  let latest: Date | null = null;
  let latestUploadDate: Date | null = null;

  for (const doc of imports) {
    let d: Date | null = null;
    if (doc.reportEndDate) {
      d = new Date(doc.reportEndDate);
    } else if (doc.reportStartDate) {
      const s = new Date(doc.reportStartDate);
      d = new Date(s.getFullYear(), s.getMonth() + 1, 0); // last day of start month
    } else {
      d = new Date(doc.year, doc.month + 1, 0); // last day of report month
    }

    if (d && !isNaN(d.getTime())) {
      if (!latest || d.getTime() > latest.getTime()) {
        latest = d;
        const ud = doc.uploadDate ? new Date(doc.uploadDate) : null;
        latestUploadDate = ud && !isNaN(ud.getTime()) ? ud : null;
      }
    }
  }

  if (latest) {
    // Clamp to the report's own upload date (or now, as a safety net) so the
    // as-of date never exceeds when the data was actually captured.
    const clampDate = latestUploadDate || new Date();
    if (latest.getTime() > clampDate.getTime()) {
      latest = new Date(clampDate);
    }
  }

  return latest;
}
