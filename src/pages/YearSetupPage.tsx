// Year Transition Setup page — admin-only. Hosts the UpcomingYearSetup
// component which lets admins pre-configure numbers for an upcoming fiscal
// year and describes the automatic PTO carryover behavior.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { UpcomingYearSetup } from "@/components/UpcomingYearSetup";
import { loadSettingsAsync, defaultSettings } from "@/lib/calculations";
import type { GlobalSettings } from "@/lib/calculations";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Sparkles } from "lucide-react";

export default function YearSetupPage() {
  const [baseSettings, setBaseSettings] =
    useState<GlobalSettings>(defaultSettings);

  useEffect(() => {
    loadSettingsAsync(false)
      .then(setBaseSettings)
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-primary" /> Year Transition Setup
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Pre-configure the numbers for an upcoming fiscal year. They take
            effect automatically on January 1.
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link to="/admin?tab=settings">
            <ArrowLeft className="h-4 w-4 mr-2" /> Back to Settings
          </Link>
        </Button>
      </div>
      <UpcomingYearSetup baseSettings={baseSettings} />
    </div>
  );
}
