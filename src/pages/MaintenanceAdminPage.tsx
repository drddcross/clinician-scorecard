import MaintenanceToggle from "@/components/MaintenanceToggle";

// Dedicated admin page for the maintenance-mode control. Reached via the
// "Maintenance Mode" link in the admin sidebar (above Global Settings).
const MaintenanceAdminPage = () => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Maintenance Mode</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Take the clinician-facing site offline while you make changes.
        </p>
      </div>
      <MaintenanceToggle />
    </div>
  );
};

export default MaintenanceAdminPage;
