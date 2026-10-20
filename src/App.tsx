// Cache-bust: v28 — use cached data on page nav, force refresh only on explicit actions
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import { useUser } from "@/lib/userContext";
import { Sidebar } from "@/components/Sidebar";

import Login from "./pages/Login";
import ClinicianDashboard from "./pages/ClinicianDashboard";
import AdminDashboard from "./pages/AdminDashboard";
import DemoScorecard from "./pages/DemoScorecard";
import YearSetupPage from "./pages/YearSetupPage";
import CalendarPage from "./pages/CalendarPage";
import WeeklyHoursPage from "./pages/WeeklyHoursPage";
import MonthlyBreakdownPage from "./pages/MonthlyBreakdownPage";
import TimeOffPage from "./pages/TimeOffPage";
import PtoBalancePage from "./pages/PtoBalancePage";
import MonthlySummaryPage from "./pages/MonthlySummaryPage";
import DeficitSurplusPage from "./pages/DeficitSurplusPage";
import DemoWeeklyHoursPage from "./pages/DemoWeeklyHoursPage";
import DemoMonthlyBreakdownPage from "./pages/DemoMonthlyBreakdownPage";
import DemoTimeOffPage from "./pages/DemoTimeOffPage";
import DemoPtoBalancePage from "./pages/DemoPtoBalancePage";
import MaintenancePage from "./pages/MaintenancePage";
import MaintenanceAdminPage from "./pages/MaintenanceAdminPage";
import { useMaintenanceGate } from "@/lib/maintenance";
import NotFound from "./pages/NotFound";

const ProtectedRoute = ({
  children,
  allowedRoles,
}: {
  children: React.ReactNode;
  allowedRoles?: string[];
}) => {
  const { role, isAuthorized, isLoading } = useUser();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-sm font-medium text-muted-foreground">
            Authenticating user...
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthorized || !role) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
};

const Layout = ({ children }: { children: React.ReactNode }) => {
  return (
    <div className="min-h-screen bg-background flex flex-col lg:flex-row">
      <Sidebar />
      <main className="flex-1 lg:pl-64 min-w-0 transition-all duration-200">
        <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">{children}</div>
      </main>
    </div>
  );
};

const AppRoutes = () => {
  const {
    role,
    isAuthorized,
    isLoading,
    userEmail,
    isClinician,
    loginAsClinicianId,
  } = useUser();
  const location = useLocation();

  // Maintenance gate: blocks non-admins from clinician-facing pages while
  // an admin is working on the site. Admins always bypass so they can turn
  // it off. Login + admin routes are never blocked.
  const isAdmin = role === "Admin";
  const maintenanceBlocked = useMaintenanceGate(isAdmin);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-xl">
        Loading...
      </div>
    );
  }

  const defaultPath = role === "Admin" && !isClinician ? "/admin" : "/";
  const from = (location.state as any)?.from?.pathname || defaultPath;

  // Clinician-facing routes that should be hidden during maintenance.
  const isClinicianRoute =
    location.pathname === "/" ||
    location.pathname === "/calendar" ||
    location.pathname === "/weekly-hours" ||
    location.pathname === "/monthly-breakdown" ||
    location.pathname === "/time-off" ||
    location.pathname === "/pto-balance";

  if (maintenanceBlocked && isClinicianRoute) {
    return <MaintenancePage />;
  }

  // Dual-role users (Admin + Clinician) can visit "/" to see their own scorecard.
  // Pure admins get redirected to /admin — UNLESS they're previewing a clinician.
  const AdminRedirect = () => {
    if (role === "Admin" && !isClinician && !loginAsClinicianId) {
      return <Navigate to="/admin" replace />;
    }
    return (
      <ProtectedRoute>
        <Layout>
          <ClinicianDashboard />
        </Layout>
      </ProtectedRoute>
    );
  };

  return (
    <Routes>
      <Route
        path="/login"
        element={isAuthorized ? <Navigate to={from} replace /> : <Login />}
      />
      <Route path="/" element={<AdminRedirect />} />
      <Route
        path="/clinician/:id"
        element={
          <ProtectedRoute allowedRoles={["Admin"]}>
            <Layout>
              <ClinicianDashboard />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/mock"
        element={
          <ProtectedRoute allowedRoles={["Admin"]}>
            <div className="min-h-screen bg-background flex flex-col lg:flex-row">
              <Sidebar forceMode="clinician" demoMode />
              <main className="flex-1 lg:pl-64 min-w-0 transition-all duration-200">
                <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
                  <DemoScorecard />
                </div>
              </main>
            </div>
          </ProtectedRoute>
        }
      />
      <Route
        path="/mock/weekly-hours"
        element={
          <ProtectedRoute allowedRoles={["Admin"]}>
            <div className="min-h-screen bg-background flex flex-col lg:flex-row">
              <Sidebar forceMode="clinician" demoMode />
              <main className="flex-1 lg:pl-64 min-w-0 transition-all duration-200">
                <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
                  <DemoWeeklyHoursPage />
                </div>
              </main>
            </div>
          </ProtectedRoute>
        }
      />
      <Route
        path="/mock/monthly-breakdown"
        element={
          <ProtectedRoute allowedRoles={["Admin"]}>
            <div className="min-h-screen bg-background flex flex-col lg:flex-row">
              <Sidebar forceMode="clinician" demoMode />
              <main className="flex-1 lg:pl-64 min-w-0 transition-all duration-200">
                <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
                  <DemoMonthlyBreakdownPage />
                </div>
              </main>
            </div>
          </ProtectedRoute>
        }
      />
      <Route
        path="/mock/time-off"
        element={
          <ProtectedRoute allowedRoles={["Admin"]}>
            <div className="min-h-screen bg-background flex flex-col lg:flex-row">
              <Sidebar forceMode="clinician" demoMode />
              <main className="flex-1 lg:pl-64 min-w-0 transition-all duration-200">
                <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
                  <DemoTimeOffPage />
                </div>
              </main>
            </div>
          </ProtectedRoute>
        }
      />
      <Route
        path="/mock/pto-balance"
        element={
          <ProtectedRoute allowedRoles={["Admin"]}>
            <div className="min-h-screen bg-background flex flex-col lg:flex-row">
              <Sidebar forceMode="clinician" demoMode />
              <main className="flex-1 lg:pl-64 min-w-0 transition-all duration-200">
                <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
                  <DemoPtoBalancePage />
                </div>
              </main>
            </div>
          </ProtectedRoute>
        }
      />
      <Route
        path="/year-setup"
        element={
          <ProtectedRoute allowedRoles={["Admin"]}>
            <Layout>
              <YearSetupPage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/maintenance"
        element={
          <ProtectedRoute allowedRoles={["Admin"]}>
            <Layout>
              <MaintenanceAdminPage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/calendar"
        element={
          <ProtectedRoute>
            <Layout>
              <CalendarPage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/weekly-hours"
        element={
          <ProtectedRoute>
            <Layout>
              <WeeklyHoursPage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/monthly-breakdown"
        element={
          <ProtectedRoute>
            <Layout>
              <MonthlyBreakdownPage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/time-off"
        element={
          <ProtectedRoute>
            <Layout>
              <TimeOffPage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/pto-balance"
        element={
          <ProtectedRoute>
            <Layout>
              <PtoBalancePage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/monthly-summary"
        element={
          <ProtectedRoute allowedRoles={["Admin"]}>
            <Layout>
              <MonthlySummaryPage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/deficit-surplus"
        element={
          <ProtectedRoute allowedRoles={["Admin"]}>
            <Layout>
              <DeficitSurplusPage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={["Admin"]}>
            <Layout>
              <AdminDashboard />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

const App = () => {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
};

export default App;
