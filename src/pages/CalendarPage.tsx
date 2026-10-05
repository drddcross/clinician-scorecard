// CalendarPage — shared calendar page for clinicians and admins.
// Clinicians see office hours, holidays, their working hours, and events (read-only).
// Admins can additionally add/edit/delete events.
import { useState, useEffect, useCallback } from "react";
import { useUser } from "@/lib/userContext";
import {
  loadSettingsAsync,
  loadCliniciansAsync,
  GlobalSettings,
  defaultSettings,
  ClinicianProfile,
} from "@/lib/calculations";
import { CalendarEvent, loadCalendarEventsAsync } from "@/lib/calendarEvents";
import { CalendarView } from "@/components/CalendarView";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";

export default function CalendarPage() {
  const { role, userEmail, userName } = useUser();
  const isAdmin = role === "Admin";
  const [settings, setSettings] = useState<GlobalSettings>(defaultSettings);
  const [clinicians, setClinicians] = useState<ClinicianProfile[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async () => {
    const [s, c, ev] = await Promise.all([
      loadSettingsAsync(false).catch(() => defaultSettings),
      loadCliniciansAsync(false).catch(() => [] as ClinicianProfile[]),
      loadCalendarEventsAsync(false).catch(() => [] as CalendarEvent[]),
    ]);
    setSettings(s || defaultSettings);
    setClinicians(c);
    setEvents(ev);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Find the current clinician's profile (for working hours display)
  const normalizeName = (n: string) =>
    n
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
  const myProfile = userEmail
    ? clinicians.find(
        (c) => c.email?.toLowerCase() === userEmail.toLowerCase(),
      ) ||
      clinicians.find(
        (c) => normalizeName(c.name) === normalizeName(userName || ""),
      )
    : undefined;

  const reloadEvents = useCallback(async () => {
    const ev = await loadCalendarEventsAsync(true);
    setEvents(ev);
  }, []);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-sm font-medium text-muted-foreground">
            Loading calendar...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6 max-w-7xl mx-auto">
      <div className="border-b pb-6">
        <h1 className="text-3xl font-bold tracking-tight">Calendar</h1>
        <p className="text-muted-foreground mt-1">
          Office hours, holidays, your schedule, and upcoming events.
          {isAdmin && " As an admin, you can add and manage events."}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Practice Calendar</CardTitle>
          <CardDescription>
            View by day, week, or month. Shows office open/closed status,
            holidays,
            {myProfile ? " your working hours," : ""} and scheduled events.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CalendarView
            events={events}
            holidays={settings.holidays || []}
            officeWorkDays={
              settings.officeWorkDays || defaultSettings.officeWorkDays
            }
            clinicianWorkingDays={myProfile?.workingDays}
            clinicianDaySchedule={
              myProfile?.daySchedule as
                Record<string, { availability?: string[] }> | undefined
            }
            isAdmin={isAdmin}
            currentUser={userEmail || userName || undefined}
            onEventsChanged={reloadEvents}
          />
        </CardContent>
      </Card>
    </div>
  );
}
