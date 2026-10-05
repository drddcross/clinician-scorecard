// ClinicianCalendarCard — embeds the shared calendar directly on the
// clinician scorecard so pure clinicians (who have no sidebar) can still
// view office hours, holidays, their working hours, and events.
import { useState, useEffect, useCallback } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { CalendarView } from "@/components/CalendarView";
import { CalendarEvent, loadCalendarEventsAsync } from "@/lib/calendarEvents";
import {
  GlobalSettings,
  ClinicianProfile,
  defaultSettings,
} from "@/lib/calculations";

interface ClinicianCalendarCardProps {
  settings: GlobalSettings;
  profile?: ClinicianProfile;
  isAdmin: boolean;
  currentUser?: string;
  embedded?: boolean;
}

export function ClinicianCalendarCard({
  settings,
  profile,
  isAdmin,
  currentUser,
  embedded = false,
}: ClinicianCalendarCardProps) {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loaded, setLoaded] = useState(false);

  const loadEvents = useCallback(async () => {
    const ev = await loadCalendarEventsAsync(false).catch(
      () => [] as CalendarEvent[],
    );
    setEvents(ev);
    setLoaded(true);
  }, []);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const reloadEvents = useCallback(async () => {
    const ev = await loadCalendarEventsAsync(true);
    setEvents(ev);
  }, []);

  if (!loaded) {
    return (
      <div className="flex items-center justify-center h-24">
        <div className="h-6 w-6 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (embedded) {
    return (
      <CalendarView
        events={events}
        holidays={settings.holidays || []}
        officeWorkDays={
          settings.officeWorkDays || defaultSettings.officeWorkDays
        }
        clinicianWorkingDays={profile?.workingDays}
        clinicianDaySchedule={
          profile?.daySchedule as
            Record<string, { availability?: string[] }> | undefined
        }
        isAdmin={isAdmin}
        currentUser={currentUser}
        onEventsChanged={reloadEvents}
        compact
      />
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Calendar</CardTitle>
        <CardDescription>
          Office hours, holidays, your working hours, and scheduled events.
          {isAdmin && " As an admin, you can add and manage events."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <CalendarView
          events={events}
          holidays={settings.holidays || []}
          officeWorkDays={
            settings.officeWorkDays || defaultSettings.officeWorkDays
          }
          clinicianWorkingDays={profile?.workingDays}
          clinicianDaySchedule={
            profile?.daySchedule as
              Record<string, { availability?: string[] }> | undefined
          }
          isAdmin={isAdmin}
          currentUser={currentUser}
          onEventsChanged={reloadEvents}
        />
      </CardContent>
    </Card>
  );
}
