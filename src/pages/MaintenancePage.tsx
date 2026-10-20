import { useEffect, useState } from "react";
import { Wrench, RefreshCw } from "lucide-react";
import { getMaintenance, type MaintenanceState } from "@/lib/maintenance";

// Branded maintenance page shown to clinicians when an admin has enabled
// maintenance mode. Admins always bypass this (handled in App.tsx).
const MaintenancePage = () => {
  const [state, setState] = useState<MaintenanceState>(getMaintenance());

  useEffect(() => {
    // Update live if an admin toggles maintenance in another tab.
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === "cacts_maintenance" ||
        e.key === "cacts_maintenance_message"
      ) {
        setState(getMaintenance());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const message =
    state.message?.trim() ||
    "We're making a few improvements to your scorecard. Please check back shortly.";

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="max-w-lg w-full">
        <div className="bg-card border border-border rounded-2xl shadow-lg overflow-hidden">
          {/* Header band */}
          <div className="bg-primary px-8 py-10 flex flex-col items-center text-center">
            <div className="bg-white/15 rounded-full p-4 mb-4">
              <Wrench className="h-10 w-10 text-primary-foreground" />
            </div>
            <img
              src="https://vibe.filesafe.space/1781204997029787642/assets/7cdc7dc9-7c74-4d0a-bc2e-f0bdaa11fb76.png"
              alt="CACTS Counseling"
              className="h-12 w-auto object-contain mb-3 bg-white/95 rounded-lg px-3 py-1"
            />
            <h1 className="text-2xl font-bold text-primary-foreground tracking-tight">
              Under Maintenance
            </h1>
          </div>

          {/* Body */}
          <div className="px-8 py-8 text-center">
            <p className="text-foreground text-base leading-relaxed">
              {message}
            </p>
            <p className="text-sm text-muted-foreground mt-4">
              The CACTS Counseling Hours of Care Scorecard will be back online
              soon. Thank you for your patience.
            </p>

            <button
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-primary hover:text-primary/80 transition-colors"
            >
              <RefreshCw className="h-4 w-4" />
              Try again
            </button>
          </div>
        </div>
        <p className="text-center text-xs text-muted-foreground mt-6">
          © {new Date().getFullYear()} CACTS Counseling
        </p>
      </div>
    </div>
  );
};

export default MaintenancePage;
