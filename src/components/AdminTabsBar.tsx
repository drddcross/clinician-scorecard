import { useSearchParams } from "react-router-dom";
import { cn } from "@/lib/utils";
import { SyncAllReportsButton } from "@/components/ReportSyncButton";

const TABS = [
  { value: "clinicians", label: "Clinician Roster" },
  { value: "documents", label: "Attendance Reports" },
  { value: "settings", label: "Global Settings" },
] as const;

/**
 * Visible tab strip for the Admin Dashboard. Controls the same `?tab=`
 * search param that AdminDashboard reads to decide which content to show.
 * Rendered outside the page's internal <Tabs> so it works without editing
 * that large file.
 *
 * On the "Attendance Reports" tab it also renders a "Sync All to SharePoint"
 * button — the one-click recovery action that re-pushes every report so all
 * other admins see them.
 */
export const AdminTabsBar = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get("tab");
  let active = "clinicians";
  if (raw === "settings") active = "settings";
  else if (raw === "documents" || raw === "reports") active = "documents";

  return (
    <div className="flex items-center justify-between gap-2 border-b mb-4">
      <div className="flex gap-1">
        {TABS.map((t) => (
          <button
            key={t.value}
            onClick={() => setSearchParams({ tab: t.value })}
            className={cn(
              "px-4 py-2 text-sm font-medium rounded-t-md transition-colors -mb-px border-b-2",
              active === t.value
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {active === "documents" && <SyncAllReportsButton />}
    </div>
  );
};
