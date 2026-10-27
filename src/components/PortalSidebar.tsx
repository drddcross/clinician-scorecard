// PortalSidebar — the MyCACTS portal side menu. Shown on portal routes
// (/ and /settings). Everyone sees the same links (Dashboard + their apps).
// Super Admins get an extra "MyCACTS Admin" section below with Settings.
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useUser } from "@/lib/userContext";
import { useMsal } from "@azure/msal-react";
import { emergencySignOut } from "@/lib/msalConfig";
import { useMyCacts } from "@/hooks/useMyCacts";
import {
  LayoutDashboard,
  Settings,
  LogOut,
  Menu,
  X,
  Shield,
  Award,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

// Map app icon names → components so the sidebar can render them.
const ICONS: Record<string, typeof Award> = { Award };

export function PortalSidebar() {
  const { userName, userEmail } = useUser();
  const { instance } = useMsal();
  const { isSuperAdmin, accessibleApps, currentUser } = useMyCacts();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSignOut = () => emergencySignOut();

  const isActive = (href: string) =>
    href === "/"
      ? location.pathname === "/" && !location.search
      : location.pathname === href || location.pathname.startsWith(href + "/");

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-card border-r border-border select-none">
      {/* Branding */}
      <div className="p-6 border-b border-border flex flex-col items-center justify-center bg-background/50">
        <div className="w-full bg-white rounded-xl p-3 shadow-sm border border-border/40 flex items-center justify-center mb-3">
          <img
            src="https://vibe.filesafe.space/1781204997029787642/assets/7cdc7dc9-7c74-4d0a-bc2e-f0bdaa11fb76.png"
            alt="CACTS Counseling"
            className="h-12 w-auto object-contain"
          />
        </div>
        <div className="text-center">
          <span className="text-xs font-semibold tracking-wider uppercase text-muted-foreground block">
            MyCACTS
          </span>
          <span className="text-sm font-bold text-foreground">
            Staff Intranet
          </span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 ${
            isActive("/")
              ? "bg-primary text-primary-foreground font-semibold shadow-sm"
              : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
          }`}
        >
          <LayoutDashboard
            className={`h-4 w-4 shrink-0 ${isActive("/") ? "text-primary-foreground" : "text-muted-foreground"}`}
          />
          <span>Dashboard</span>
        </Link>

        {/* Apps section */}
        {accessibleApps.length > 0 && (
          <>
            <p className="px-3.5 pt-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Apps
            </p>
            {accessibleApps.map((app) => {
              const Icon = ICONS[app.icon] || Award;
              const active = location.pathname.startsWith(app.entryPath);
              return (
                <Link
                  key={app.id}
                  to={app.entryPath}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 ${
                    active
                      ? "bg-primary text-primary-foreground font-semibold shadow-sm"
                      : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? "text-primary-foreground" : "text-muted-foreground"}`}
                  />
                  <span>{app.name}</span>
                </Link>
              );
            })}
          </>
        )}

        {/* Super Admin section — extra MyCACTS links below the others */}
        {isSuperAdmin && (
          <>
            <p className="px-3.5 pt-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              MyCACTS Admin
            </p>
            <Link
              to="/settings"
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 ${
                isActive("/settings")
                  ? "bg-primary text-primary-foreground font-semibold shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
              }`}
            >
              <Settings
                className={`h-4 w-4 shrink-0 ${isActive("/settings") ? "text-primary-foreground" : "text-muted-foreground"}`}
              />
              <span>Settings</span>
            </Link>
          </>
        )}
      </nav>

      {/* User Info & Sign Out */}
      <div className="p-4 border-t border-border bg-background/50 space-y-3">
        <div className="flex items-center gap-2.5 px-2">
          <div className="h-8 w-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs uppercase">
            {(userName || userEmail || "U").charAt(0)}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold truncate text-foreground">
              {userName || "User"}
            </p>
            <p className="text-[11px] text-muted-foreground truncate">
              {userEmail}
            </p>
          </div>
          <Badge
            variant="outline"
            className="text-[10px] uppercase font-bold px-1.5 py-0.2 shrink-0"
          >
            {isSuperAdmin ? (
              <span className="flex items-center gap-1">
                <Shield className="h-2.5 w-2.5" /> Super
              </span>
            ) : (
              currentUser?.mycactsRole || "Staff"
            )}
          </Badge>
        </div>

        <div className="pt-1">
          <Button
            variant="outline"
            size="sm"
            onClick={handleSignOut}
            className="h-8 w-full text-xs font-normal border-border text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <LogOut className="h-3.5 w-3.5 mr-1" />
            Sign Out
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop */}
      <aside className="hidden lg:block fixed left-0 top-0 bottom-0 w-64 z-30 no-print">
        <SidebarContent />
      </aside>

      {/* Mobile top bar */}
      <div className="lg:hidden sticky top-0 z-40 bg-card border-b border-border px-4 py-3 flex items-center justify-between shadow-sm no-print">
        <div className="flex items-center gap-3">
          <div className="bg-white rounded-md p-1 border border-border/40 flex items-center justify-center">
            <img
              src="https://vibe.filesafe.space/1781204997029787642/assets/7cdc7dc9-7c74-4d0a-bc2e-f0bdaa11fb76.png"
              alt="CACTS Logo"
              className="h-7 w-auto object-contain"
            />
          </div>
          <span className="font-bold text-sm text-foreground">MyCACTS</span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-1.5 h-9 w-9"
        >
          {mobileOpen ? (
            <X className="h-5 w-5" />
          ) : (
            <Menu className="h-5 w-5" />
          )}
        </Button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex no-print">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm transition-opacity"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-full bg-card h-full shadow-2xl flex flex-col z-10">
            <SidebarContent />
          </div>
        </div>
      )}
    </>
  );
}
