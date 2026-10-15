// CSV export helper for the Deficit & Surplus page.
import { format } from "date-fns";

export interface DeficitSurplusRow {
  name: string;
  isPartTime: boolean;
  requiredPace: number;
  paceNeeded: number;
  diffPerWeek: number;
  weeksRemaining: number;
  totalDiff: number;
  isBehind: boolean;
  isAhead: boolean;
}

export interface DeficitSurplusSummary {
  behindCount: number;
  aheadCount: number;
  onTargetCount: number;
  totalDeficit: number;
  totalSurplus: number;
  netTotal: number;
  avgDeficitPerWeek: number;
  avgSurplusPerWeek: number;
  avgDeficitTotal: number;
  avgSurplusTotal: number;
  avgOriginalPace: number;
  avgPaceNeeded: number;
  avgWeeksRemaining: number;
}

function escapeCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function buildDeficitSurplusCsv(
  rows: DeficitSurplusRow[],
  summary: DeficitSurplusSummary,
  asOfDate: Date | null,
  generatedDate: Date,
): string {
  const header = [
    "Clinician",
    "Type",
    "Original Pace",
    "Pace Needed",
    "Diff/Week",
    "Weeks Left",
    "Total Deficit",
    "Total Surplus",
    "Status",
  ];

  const lines = rows.map((r) => [
    r.name,
    r.isPartTime ? "Part-Time" : "Full-Time",
    r.isPartTime ? "" : r.requiredPace.toFixed(1),
    r.isPartTime ? "" : r.paceNeeded.toFixed(1),
    r.isPartTime ? "" : Math.abs(r.diffPerWeek).toFixed(1),
    r.isPartTime ? "" : r.weeksRemaining.toFixed(1),
    r.isPartTime || !r.isBehind ? "" : Math.abs(r.totalDiff).toFixed(1),
    r.isPartTime || !r.isAhead ? "" : Math.abs(r.totalDiff).toFixed(1),
    r.isPartTime
      ? "Pace-tracked"
      : r.isBehind
        ? "Behind"
        : r.isAhead
          ? "Ahead"
          : "On Target",
  ]);

  const summaryRows: string[][] = [
    [],
    ["SUMMARY"],
    ["Clinicians Behind", String(summary.behindCount)],
    ["Clinicians Ahead", String(summary.aheadCount)],
    ["On Target", String(summary.onTargetCount)],
    ["Total Deficit (visits)", summary.totalDeficit.toFixed(1)],
    ["Total Surplus (visits)", summary.totalSurplus.toFixed(1)],
    ["Net (surplus - deficit)", summary.netTotal.toFixed(1)],
    ["Avg deficit/week", summary.avgDeficitPerWeek.toFixed(1)],
    ["Avg surplus/week", summary.avgSurplusPerWeek.toFixed(1)],
    ["Avg total deficit", summary.avgDeficitTotal.toFixed(1)],
    ["Avg total surplus", summary.avgSurplusTotal.toFixed(1)],
    ["Avg original pace", summary.avgOriginalPace.toFixed(1)],
    ["Avg pace needed", summary.avgPaceNeeded.toFixed(1)],
    ["Avg weeks remaining", summary.avgWeeksRemaining.toFixed(1)],
    ["As of", asOfDate ? format(asOfDate, "MMM d, yyyy") : ""],
  ];

  return [header, ...lines, ...summaryRows]
    .map((row) => row.map((c) => escapeCell(String(c ?? ""))).join(","))
    .join("\n");
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportDeficitSurplusCsv(
  rows: DeficitSurplusRow[],
  summary: DeficitSurplusSummary,
  asOfDate: Date | null,
  generatedDate: Date,
) {
  const csv = buildDeficitSurplusCsv(rows, summary, asOfDate, generatedDate);
  downloadCsv(
    `deficit-surplus-${format(generatedDate, "yyyy-MM-dd")}.csv`,
    csv,
  );
}
