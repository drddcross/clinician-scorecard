import { useSearchParams } from "react-router-dom";
import { cn } from "@/lib/utils";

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
 */
export const AdminTabsBar = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get("tab");
  let active = "clinicians";
  if (raw === "settings") active = "settings";
  else if (raw === "documents" || raw === "reports") active = "documents";

  return (
    <div className="flex gap-1 border-b mb-4">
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
  );
};
