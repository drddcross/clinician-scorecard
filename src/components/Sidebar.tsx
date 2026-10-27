import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useUser } from "@/lib/userContext";
import { useMsal } from "@azure/msal-react";
import { emergencySignOut } from "@/lib/msalConfig";
import {
  LayoutDashboard,
  Users,
  UserX,
  History,
  FileText,
  LogOut,
  Menu,
  X,
  Eye,
  Shield,
  UserCheck,
  CalendarCheck,
  Settings,
  Presentation,
  Sparkles,
  CalendarDays,
  Award,
  Scale,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export const Sidebar = ({
  forceMode,
  demoMode,
}: {
  forceMode?: "admin" | "clinician";
  demoMode?: boolean;
}) => {
  const {
    role,
    isClinician,
    userEmail,
    userName,
    loginAsClinicianId,
    setLoginAsClinicianId,
  } = useUser();
  const { instance } = useMsal();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSignOut = () => {
    // Use emergencySignOut which clears all cache and handles errors gracefully
    emergencySignOut();
  };

  // forceMode lets a page (e.g. the Demo Scorecard) render the sidebar exactly
  // as a clinician (or admin) would see it, regardless of the signed-in user's
  // actual role.
  const isAdmin = forceMode ? forceMode === "admin" : role === "Admin";
  const isDemoClinician = forceMode === "clinician";

  const adminNavItems = [
    { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
    { label: "Clinician Roster", href: "/admin?tab=roster", icon: Users },
    {
      label: "Time-off Requests",
      href: "/admin?tab=timeoff",
      icon: CalendarCheck,
    },
    { label: "Attendance Reports", href: "/admin?tab=reports", icon: FileText },
    { label: "Monthly Summary", href: "/monthly-summary", icon: History },
    { label: "Deficit & Surplus", href: "/deficit-surplus", icon: Scale },
    { label: "Calendar", href: "/calendar", icon: CalendarDays },
  ];

  // If admin is also a clinician, add "My Scorecard" link at the top.
  // Points to the scorecard app entry so dual-role admins reach their own
  // scorecard through the app's own side menu.
  if (isClinician && isAdmin) {
    adminNavItems.unshift({
      label: "My Scorecard",
      href: "/app/scorecard",
      icon: UserCheck,
    });
  }

  const clinicianNavItems = [
    {
      label: "My Scorecard",
      href: demoMode ? "/mock" : "/app/scorecard",
      icon: LayoutDashboard,
    },
    {
      label: "Monthly Breakdown",
      href: demoMode ? "/mock/monthly-breakdown" : "/monthly-breakdown",
      icon: FileText,
    },
    {
      label: "Weekly Hours & Availability",
      href: demoMode ? "/mock/weekly-hours" : "/weekly-hours",
      icon: CalendarDays,
    },
    {
      label: "PTO Balance",
      href: demoMode ? "/mock/pto-balance" : "/pto-balance",
      icon: Award,
    },
    {
      label: "Time-Off Requests",
      href: demoMode ? "/mock/time-off" : "/time-off",
      icon: CalendarCheck,
    },
  ];

  if (isClinician && isAdmin) {
    clinicianNavItems.push({
      label: "Admin Portal",
      href: "/admin",
      icon: Shield,
    });
  }

  const navItems = isAdmin ? adminNavItems : clinicianNavItems;

  const isActive = (href: string) => {
    // Hash anchor links (e.g. "/#weekly-availability") — active when on the
    // scorecard route and the hash matches.
    if (href.includes("#")) {
      const [path, hash] = href.split("#");
      return (
        location.pathname === (path || "/") && location.hash === `#${hash}`
      );
    }
    if (href === "/app/scorecard") {
      return location.pathname === "/app/scorecard" && !location.search;
    }
    if (href === "/admin") {
      return location.pathname === "/admin" && !location.search;
    }
    if (href.includes("?tab=")) {
      const tabParam = href.split("?tab=")[1];
      return (
        location.pathname === "/admin" &&
        location.search.includes(`tab=${tabParam}`)
      );
    }
    return location.pathname === href;
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-card border-r border-border select-none">
      {/* Top Header & Centered Logo */}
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
            {isAdmin ? "Admin Portal" : "Clinician Portal"}
          </span>
          <span className="text-sm font-bold text-foreground">
            Hours of Care Scorecard
          </span>
        </div>
      </div>

      {/* Viewing As / Impersonation Banner */}
      {loginAsClinicianId && (
        <div className="mx-4 mt-4 p-3 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs flex flex-col gap-2">
          <div className="flex items-center gap-1.5 font-medium">
            <Eye className="h-4 w-4 shrink-0 text-amber-600" />
            <span>Viewing As Clinician (Read Only)</span>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs border-amber-500/40 hover:bg-amber-500/20"
            onClick={() => setLoginAsClinicianId(null)}
          >
            Exit View As
          </Button>
        </div>
      )}

      {/* Navigation Items */}
      <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          const hash = item.href.includes("#") ? item.href.split("#")[1] : null;

          const handleClick = () => {
            setMobileOpen(false);
            if (hash) {
              // If already on the scorecard, just scroll; otherwise the route
              // change + hash will trigger the scroll after render.
              setTimeout(() => {
                const el = document.getElementById(hash);
                if (el) {
                  el.scrollIntoView({ behavior: "smooth", block: "start" });
                }
              }, 120);
            }
          };

          return (
            <Link
              key={item.href}
              to={item.href}
              onClick={handleClick}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 ${
                active
                  ? "bg-primary text-primary-foreground font-semibold shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${active ? "text-primary-foreground" : "text-muted-foreground"}`}
              />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Admin-only secondary links */}
      {isAdmin && (
        <div className="px-4 pb-2 space-y-1.5">
          <Link
            to="/mock"
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 ${
              isActive("/mock")
                ? "bg-primary text-primary-foreground font-semibold shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
            }`}
          >
            <Presentation
              className={`h-4 w-4 shrink-0 ${isActive("/mock") ? "text-primary-foreground" : "text-muted-foreground"}`}
            />
            <span>Demo Scorecard</span>
          </Link>
          <Link
            to="/year-setup"
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 ${
              isActive("/year-setup")
                ? "bg-primary text-primary-foreground font-semibold shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
            }`}
          >
            <Sparkles
              className={`h-4 w-4 shrink-0 ${isActive("/year-setup") ? "text-primary-foreground" : "text-muted-foreground"}`}
            />
            <span>Year Transition</span>
          </Link>
          <Link
            to="/maintenance"
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 ${
              isActive("/maintenance")
                ? "bg-primary text-primary-foreground font-semibold shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
            }`}
          >
            <Wrench
              className={`h-4 w-4 shrink-0 ${isActive("/maintenance") ? "text-primary-foreground" : "text-muted-foreground"}`}
            />
            <span>Maintenance Mode</span>
          </Link>
          <Link
            to="/admin?tab=settings"
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 ${
              isActive("/admin?tab=settings")
                ? "bg-primary text-primary-foreground font-semibold shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
            }`}
          >
            <Settings
              className={`h-4 w-4 shrink-0 ${isActive("/admin?tab=settings") ? "text-primary-foreground" : "text-muted-foreground"}`}
            />
            <span>Global Settings</span>
          </Link>
        </div>
      )}

      {/* User Info & Quick Actions Footer */}
      <div className="p-4 border-t border-border bg-background/50 space-y-3">
        <div className="flex items-center gap-2.5 px-2">
          <div className="h-8 w-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs uppercase">
            {(isDemoClinician ? "D" : userName || userEmail || "U").charAt(0)}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold truncate text-foreground">
              {isDemoClinician ? "Demo Clinician" : userName || "User"}
            </p>
            <p className="text-[11px] text-muted-foreground truncate">
              {isDemoClinician ? "demo@cactscounseling.com" : userEmail}
            </p>
          </div>
          <Badge
            variant="outline"
            className="text-[10px] uppercase font-bold px-1.5 py-0.2 shrink-0"
          >
            {isDemoClinician ? "Clinician" : role}
          </Badge>
        </div>

        <div className="pt-1">
          <Button
            variant="outline"
            size="sm"
            onClick={isDemoClinician ? () => {} : handleSignOut}
            disabled={isDemoClinician}
            className="h-8 w-full text-xs font-normal border-border text-destructive hover:bg-destructive/10 hover:text-destructive disabled:opacity-50 disabled:cursor-not-allowed"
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
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block fixed left-0 top-0 bottom-0 w-64 z-30 no-print">
        <SidebarContent />
      </aside>

      {/* Mobile Top Header Navigation */}
      <div className="lg:hidden sticky top-0 z-40 bg-card border-b border-border px-4 py-3 flex items-center justify-between shadow-sm no-print">
        <div className="flex items-center gap-3">
          <div className="bg-white rounded-md p-1 border border-border/40 flex items-center justify-center">
            <img
              src="https://vibe.filesafe.space/1781204997029787642/assets/7cdc7dc9-7c74-4d0a-bc2e-f0bdaa11fb76.png"
              alt="CACTS Logo"
              className="h-7 w-auto object-contain"
            />
          </div>
          <span className="font-bold text-sm text-foreground">
            Hours of Care Scorecard
          </span>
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

      {/* Mobile Menu Drawer Overlay */}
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
};
