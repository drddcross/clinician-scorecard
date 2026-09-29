// ReportSyncBundle — re-exports the report-related components + helpers so
// AdminDashboard can import them from a single line (the dashboard file is
// very large and we want to keep its import block lean).
export { ReportViewerDialog } from "@/components/ReportViewerDialog";
export {
  ReportSyncButton,
  SyncAllReportsButton,
} from "@/components/ReportSyncButton";
export { computeReportDates, reportRangeLabel } from "@/lib/reportDateRange";
