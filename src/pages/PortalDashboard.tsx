// PortalDashboard — the shared MyCACTS home. Everyone sees the same layout:
// Header → Announcements → Metric Dashboard Cards → Agenda/Calendar → Apps.
// Placeholder content for now (real data wired later).
import { useUser } from "@/lib/userContext";
import { useMyCacts } from "@/hooks/useMyCacts";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Megaphone,
  BarChart3,
  CalendarDays,
  LayoutGrid,
  ArrowRight,
  Award,
  Users,
  TrendingUp,
  Clock,
} from "lucide-react";

const APP_ICONS: Record<string, typeof Award> = { Award };

export default function PortalDashboard() {
  const { userName } = useUser();
  const { accessibleApps, isSuperAdmin, settings } = useMyCacts();
  const today = new Date();
  const greeting = (() => {
    const h = today.getHours();
    if (h < 12) return "Good morning";
    if (h < 18) return "Good afternoon";
    return "Good evening";
  })();

  const announcements = settings.announcements || [];
  const pinnedAnnouncements = announcements.filter((a) => a.pinned);
  const otherAnnouncements = announcements.filter((a) => !a.pinned);

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 border-b pb-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            {greeting}, {userName?.split(" ")[0] || "there"}
          </h1>
          <p className="text-muted-foreground mt-1">
            {today.toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </p>
        </div>
        {isSuperAdmin && (
          <Badge
            variant="outline"
            className="bg-primary/10 text-primary border-primary/30 self-start"
          >
            Super Admin
          </Badge>
        )}
      </header>

      {/* Announcements */}
      <section>
        <h2 className="text-lg font-semibold flex items-center gap-2 mb-3">
          <Megaphone className="h-5 w-5 text-muted-foreground" />
          Announcements
        </h2>
        {announcements.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              No announcements right now.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {pinnedAnnouncements.map((a) => (
              <Card key={a.id} className="border-primary/30">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base">{a.title}</CardTitle>
                    <Badge
                      variant="outline"
                      className="bg-primary/10 text-primary border-primary/30 text-[10px]"
                    >
                      Pinned
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="pt-0 text-sm text-muted-foreground">
                  {a.body}
                </CardContent>
              </Card>
            ))}
            {otherAnnouncements.map((a) => (
              <Card key={a.id}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{a.title}</CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-sm text-muted-foreground">
                  {a.body}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Metric Dashboard Cards */}
      <section>
        <h2 className="text-lg font-semibold flex items-center gap-2 mb-3">
          <BarChart3 className="h-5 w-5 text-muted-foreground" />
          Metrics
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Active Staff
              </CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">—</div>
              <p className="text-xs text-muted-foreground">Placeholder</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Visits (MTD)
              </CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">—</div>
              <p className="text-xs text-muted-foreground">Placeholder</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Open Requests
              </CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">—</div>
              <p className="text-xs text-muted-foreground">Placeholder</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Apps Live</CardTitle>
              <LayoutGrid className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{accessibleApps.length}</div>
              <p className="text-xs text-muted-foreground">Available to you</p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Agenda / Calendar */}
      <section>
        <h2 className="text-lg font-semibold flex items-center gap-2 mb-3">
          <CalendarDays className="h-5 w-5 text-muted-foreground" />
          Agenda
        </h2>
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            <CalendarDays className="h-8 w-8 mx-auto mb-2 opacity-40" />
            Your agenda will appear here.
          </CardContent>
        </Card>
      </section>

      {/* Apps */}
      <section>
        <h2 className="text-lg font-semibold flex items-center gap-2 mb-3">
          <LayoutGrid className="h-5 w-5 text-muted-foreground" />
          Your Apps
        </h2>
        {accessibleApps.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              You don't have access to any apps yet. Contact a Super Admin.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {accessibleApps.map((app) => {
              const Icon = APP_ICONS[app.icon] || Award;
              return (
                <Link key={app.id} to={app.entryPath} className="group">
                  <Card className="h-full transition-all hover:shadow-md hover:border-primary/40">
                    <CardHeader>
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="flex-1">
                          <CardTitle className="text-base">
                            {app.name}
                          </CardTitle>
                        </div>
                        <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                      </div>
                    </CardHeader>
                    <CardContent className="pt-0 text-sm text-muted-foreground">
                      {app.description}
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
