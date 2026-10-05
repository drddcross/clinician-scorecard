// CalendarView — shared calendar showing office hours, holidays, clinician
// working hours, and admin-planned events. Supports day / week / month views.
import { useState, useMemo } from "react";
import {
  format,
  startOfWeek,
  endOfWeek,
  addDays,
  addMonths,
  addWeeks,
  isSameMonth,
} from "date-fns";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  CalendarRange,
  Calendar as CalendarIcon,
  Plus,
} from "lucide-react";
import {
  CalendarEvent,
  saveCalendarEventAsync,
  deleteCalendarEventAsync,
  makeEventId,
} from "@/lib/calendarEvents";
import { CATEGORY_STYLES, DAY_NAMES } from "@/lib/calendarEventTypes";
import {
  MonthView,
  WeekView,
  DayView,
  eventsForDate,
} from "@/components/CalendarViews";
import { EventEditor } from "@/components/EventEditor";

type ViewMode = "day" | "week" | "month";

interface CalendarViewProps {
  events: CalendarEvent[];
  holidays: { date: string; name: string }[];
  officeWorkDays: Record<string, boolean>;
  clinicianWorkingDays?: Record<string, boolean>;
  clinicianDaySchedule?: Record<string, { availability?: string[] }>;
  isAdmin: boolean;
  currentUser?: string;
  onEventsChanged?: () => void;
  compact?: boolean;
}

export function CalendarView({
  events,
  holidays,
  officeWorkDays,
  clinicianWorkingDays,
  clinicianDaySchedule,
  isAdmin,
  currentUser,
  onEventsChanged,
  compact = false,
}: CalendarViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("month");
  const [cursor, setCursor] = useState(new Date());
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [showEditor, setShowEditor] = useState(false);

  const holidayMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const h of holidays) m.set(h.date, h.name);
    return m;
  }, [holidays]);

  const isOfficeOpen = (date: Date): boolean => {
    const dayName = DAY_NAMES[date.getDay()];
    const dateStr = format(date, "yyyy-MM-dd");
    if (holidayMap.has(dateStr)) return false;
    return officeWorkDays ? !!officeWorkDays[dayName] : true;
  };

  const goPrev = () => {
    if (viewMode === "month") setCursor(addMonths(cursor, -1));
    else if (viewMode === "week") setCursor(addWeeks(cursor, -1));
    else setCursor(addDays(cursor, -1));
  };
  const goNext = () => {
    if (viewMode === "month") setCursor(addMonths(cursor, 1));
    else if (viewMode === "week") setCursor(addWeeks(cursor, 1));
    else setCursor(addDays(cursor, 1));
  };
  const goToday = () => setCursor(new Date());

  const headerLabel = useMemo(() => {
    if (viewMode === "month") return format(cursor, "MMMM yyyy");
    if (viewMode === "week") {
      const ws = startOfWeek(cursor, { weekStartsOn: 0 });
      const we = endOfWeek(cursor, { weekStartsOn: 0 });
      if (isSameMonth(ws, we))
        return `${format(ws, "MMM d")} – ${format(we, "d, yyyy")}`;
      return `${format(ws, "MMM d")} – ${format(we, "MMM d, yyyy")}`;
    }
    return format(cursor, "EEEE, MMMM d, yyyy");
  }, [viewMode, cursor]);

  const handleSave = async (event: CalendarEvent) => {
    await saveCalendarEventAsync(event);
    setShowEditor(false);
    setEditingEvent(null);
    onEventsChanged?.();
  };

  const handleDelete = async (id: string) => {
    await deleteCalendarEventAsync(id);
    setShowEditor(false);
    setEditingEvent(null);
    onEventsChanged?.();
  };

  const openNew = (date?: Date) => {
    setEditingEvent({
      id: makeEventId(),
      title: "",
      date: format(date || cursor, "yyyy-MM-dd"),
      allDay: true,
      category: "meeting",
      createdBy: currentUser,
    });
    setShowEditor(true);
  };

  const openEdit = (e: CalendarEvent) => {
    setEditingEvent(e);
    setShowEditor(true);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={goPrev}
            aria-label="Previous"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={goToday}>
            Today
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={goNext}
            aria-label="Next"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <h2
            className={cn(
              "font-semibold ml-2",
              compact ? "text-base" : "text-lg",
            )}
          >
            {headerLabel}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-md border border-border overflow-hidden">
            <ViewBtn
              active={viewMode === "month"}
              onClick={() => setViewMode("month")}
              icon={<CalendarRange className="h-4 w-4" />}
              label="Month"
            />
            <ViewBtn
              active={viewMode === "week"}
              onClick={() => setViewMode("week")}
              icon={<CalendarDays className="h-4 w-4" />}
              label="Week"
            />
            <ViewBtn
              active={viewMode === "day"}
              onClick={() => setViewMode("day")}
              icon={<CalendarIcon className="h-4 w-4" />}
              label="Day"
            />
          </div>
          {isAdmin && (
            <Button size="sm" onClick={() => openNew()}>
              <Plus className="h-4 w-4 mr-1" /> Add Event
            </Button>
          )}
        </div>
      </div>

      {/* Legend (hidden in compact mode) */}
      {!compact && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <LegendDot className="bg-green-500" label="Office Open" />
          <LegendDot className="bg-gray-400" label="Office Closed" />
          <LegendDot className="bg-red-500" label="Holiday" />
          {clinicianWorkingDays && (
            <LegendDot className="bg-blue-500" label="My Working Hours" />
          )}
          <span className="text-muted-foreground/60">|</span>
          {Object.entries(CATEGORY_STYLES).map(([k, v]) => (
            <LegendDot key={k} className={v.dot} label={v.label} />
          ))}
        </div>
      )}

      {/* Views */}
      {viewMode === "month" && (
        <MonthView
          cursor={cursor}
          events={events}
          holidayMap={holidayMap}
          isOfficeOpen={isOfficeOpen}
          onDayClick={(d) => {
            setCursor(d);
            setViewMode("day");
          }}
          onEditEvent={openEdit}
        />
      )}
      {viewMode === "week" && (
        <WeekView
          cursor={cursor}
          events={events}
          holidayMap={holidayMap}
          isOfficeOpen={isOfficeOpen}
          clinicianWorkingDays={clinicianWorkingDays}
          clinicianDaySchedule={clinicianDaySchedule}
          onDayClick={(d) => {
            setCursor(d);
            setViewMode("day");
          }}
          onEditEvent={openEdit}
        />
      )}
      {viewMode === "day" && (
        <DayView
          cursor={cursor}
          events={events}
          holidayMap={holidayMap}
          isOfficeOpen={isOfficeOpen}
          clinicianWorkingDays={clinicianWorkingDays}
          clinicianDaySchedule={clinicianDaySchedule}
          onEditEvent={openEdit}
        />
      )}

      {/* Event editor dialog */}
      {showEditor && editingEvent && (
        <EventEditor
          event={editingEvent}
          isAdmin={isAdmin}
          onSave={handleSave}
          onDelete={handleDelete}
          onClose={() => {
            setShowEditor(false);
            setEditingEvent(null);
          }}
        />
      )}
    </div>
  );
}

function ViewBtn({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium transition-colors",
        active
          ? "bg-primary text-primary-foreground"
          : "bg-transparent text-muted-foreground hover:bg-accent",
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function LegendDot({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("h-2.5 w-2.5 rounded-full", className)} />
      {label}
    </span>
  );
}

export { eventsForDate };
