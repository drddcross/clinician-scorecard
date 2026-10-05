// CalendarViews — Month, Week, and Day views for the shared calendar.
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  isToday,
  parseISO,
  isSameDay,
} from "date-fns";
import { cn } from "@/lib/utils";
import { Clock } from "lucide-react";
import {
  CalendarEvent,
  CATEGORY_STYLES,
  DAY_NAMES,
  DAY_LABELS,
} from "@/lib/calendarEventTypes";
import { SLOT_TIMES } from "@/lib/calculations";

function eventSpansDate(event: CalendarEvent, date: Date): boolean {
  try {
    const start = parseISO(event.date);
    if (isSameDay(start, date)) return true;
    if (event.endDate) {
      const end = parseISO(event.endDate);
      return date >= start && date <= end;
    }
    // Recurrence: from the day AFTER the original start, repeat per pattern
    const rule = event.recurrence;
    if (rule && rule !== "none" && date > start) {
      const until = event.recurrenceEndDate
        ? parseISO(event.recurrenceEndDate)
        : null;
      if (until && date > until) return false;

      if (rule === "weekly") {
        const diffDays = Math.round(
          (date.getTime() - start.getTime()) / 86_400_000,
        );
        return diffDays > 0 && diffDays % 7 === 0;
      }
      if (rule === "biweekly") {
        const diffDays = Math.round(
          (date.getTime() - start.getTime()) / 86_400_000,
        );
        return diffDays > 0 && diffDays % 14 === 0;
      }
      if (rule === "monthly") {
        return date.getDate() === start.getDate() && date > start;
      }
    }
    return false;
  } catch {
    return false;
  }
}

// Returns a label like "Weekly" or "Weekly until Dec 31, 2026" for recurring events.
export function recurrenceLabel(event: CalendarEvent): string {
  if (!event.recurrence || event.recurrence === "none") return "";
  const base =
    event.recurrence === "weekly"
      ? "Repeats weekly"
      : event.recurrence === "biweekly"
        ? "Repeats biweekly"
        : "Repeats monthly";
  if (event.recurrenceEndDate) {
    try {
      return `${base} until ${format(parseISO(event.recurrenceEndDate), "MMM d, yyyy")}`;
    } catch {
      return base;
    }
  }
  return base;
}

export function eventsForDate(
  events: CalendarEvent[],
  date: Date,
): CalendarEvent[] {
  return events
    .filter((e) => eventSpansDate(e, date))
    .sort((a, b) => (a.startTime || "").localeCompare(b.startTime || ""));
}

// ---------- Month View ----------
export function MonthView({
  cursor,
  events,
  holidayMap,
  isOfficeOpen,
  onDayClick,
  onEditEvent,
}: {
  cursor: Date;
  events: CalendarEvent[];
  holidayMap: Map<string, string>;
  isOfficeOpen: (d: Date) => boolean;
  onDayClick: (d: Date) => void;
  onEditEvent: (e: CalendarEvent) => void;
}) {
  const monthStart = startOfMonth(cursor);
  const monthEnd = endOfMonth(cursor);
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 0 });
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 0 });
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd });

  return (
    <div className="rounded-lg border border-border overflow-hidden">
      <div className="grid grid-cols-7 bg-muted/50">
        {DAY_LABELS.map((d) => (
          <div
            key={d}
            className="px-2 py-2 text-center text-xs font-semibold text-muted-foreground"
          >
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((date) => {
          const inMonth = isSameMonth(date, cursor);
          const open = isOfficeOpen(date);
          const dateStr = format(date, "yyyy-MM-dd");
          const holiday = holidayMap.get(dateStr);
          const dayEvents = eventsForDate(events, date);
          return (
            <div
              key={date.toISOString()}
              onClick={() => onDayClick(date)}
              className={cn(
                "min-h-[96px] border-r border-b border-border p-1.5 cursor-pointer hover:bg-accent/40 transition-colors",
                !inMonth && "bg-muted/30 text-muted-foreground",
                !open && inMonth && "bg-muted/20",
              )}
            >
              <div className="flex items-center justify-between">
                <span
                  className={cn(
                    "text-xs font-medium",
                    isToday(date) &&
                      "bg-primary text-primary-foreground rounded-full h-5 w-5 flex items-center justify-center",
                  )}
                >
                  {format(date, "d")}
                </span>
                {holiday && (
                  <span className="text-[10px] text-red-600 font-medium truncate max-w-[60px]">
                    {holiday}
                  </span>
                )}
              </div>
              <div className="mt-1 space-y-0.5">
                {dayEvents.slice(0, 3).map((e) => {
                  const st = CATEGORY_STYLES[e.category];
                  return (
                    <div
                      key={e.id}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        onEditEvent(e);
                      }}
                      className={cn(
                        "text-[10px] px-1 py-0.5 rounded border truncate flex items-center gap-1",
                        st.bg,
                        st.text,
                      )}
                    >
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full shrink-0",
                          st.dot,
                        )}
                      />
                      <span className="truncate">
                        {e.allDay ? "" : e.startTime || ""} {e.title}
                      </span>
                    </div>
                  );
                })}
                {dayEvents.length > 3 && (
                  <div className="text-[10px] text-muted-foreground px-1">
                    +{dayEvents.length - 3} more
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Week View ----------
export function WeekView({
  cursor,
  events,
  holidayMap,
  isOfficeOpen,
  clinicianWorkingDays,
  clinicianDaySchedule,
  onDayClick,
  onEditEvent,
}: {
  cursor: Date;
  events: CalendarEvent[];
  holidayMap: Map<string, string>;
  isOfficeOpen: (d: Date) => boolean;
  clinicianWorkingDays?: Record<string, boolean>;
  clinicianDaySchedule?: Record<string, { availability?: string[] }>;
  onDayClick: (d: Date) => void;
  onEditEvent: (e: CalendarEvent) => void;
}) {
  const ws = startOfWeek(cursor, { weekStartsOn: 0 });
  const we = endOfWeek(cursor, { weekStartsOn: 0 });
  const days = eachDayOfInterval({ start: ws, end: we });

  return (
    <div className="grid grid-cols-1 md:grid-cols-7 gap-2">
      {days.map((date) => {
        const open = isOfficeOpen(date);
        const dateStr = format(date, "yyyy-MM-dd");
        const holiday = holidayMap.get(dateStr);
        const dayEvents = eventsForDate(events, date);
        const dayName = DAY_NAMES[date.getDay()];
        const isWorkDay = clinicianWorkingDays
          ? !!clinicianWorkingDays[dayName]
          : false;
        const sched = clinicianDaySchedule?.[dayName];
        const availability = sched?.availability;
        const workSlots = availability
          ? availability
              .map((s, i) => ({ slot: SLOT_TIMES[i], type: s }))
              .filter((s) => s.type === "appointment")
          : [];

        return (
          <div
            key={date.toISOString()}
            className={cn(
              "rounded-lg border p-2 min-h-[180px] flex flex-col",
              open ? "border-border bg-card" : "border-border bg-muted/30",
              isToday(date) && "ring-2 ring-primary",
            )}
          >
            <div className="flex items-center justify-between mb-1">
              <button onClick={() => onDayClick(date)} className="text-left">
                <div className="text-xs text-muted-foreground">
                  {DAY_LABELS[date.getDay()]}
                </div>
                <div
                  className={cn(
                    "text-sm font-semibold",
                    isToday(date) && "text-primary",
                  )}
                >
                  {format(date, "MMM d")}
                </div>
              </button>
              {holiday && (
                <span className="text-[10px] text-red-600 font-medium text-right">
                  {holiday}
                </span>
              )}
            </div>
            {!open && (
              <div className="text-[10px] text-muted-foreground italic mb-1">
                Office closed
              </div>
            )}
            {isWorkDay && workSlots.length > 0 && (
              <div className="text-[10px] text-blue-700 bg-blue-50 rounded px-1 py-0.5 mb-1">
                Working: {workSlots[0].slot} –{" "}
                {workSlots[workSlots.length - 1].slot}
              </div>
            )}
            {isWorkDay && (!availability || workSlots.length === 0) && (
              <div className="text-[10px] text-blue-700 bg-blue-50 rounded px-1 py-0.5 mb-1">
                Scheduled work day
              </div>
            )}
            <div className="space-y-1 flex-1">
              {dayEvents.map((e) => {
                const st = CATEGORY_STYLES[e.category];
                return (
                  <button
                    key={e.id}
                    onClick={() => onEditEvent(e)}
                    className={cn(
                      "w-full text-left text-xs px-1.5 py-1 rounded border",
                      st.bg,
                      st.text,
                    )}
                  >
                    <div className="flex items-center gap-1">
                      <span
                        className={cn("h-2 w-2 rounded-full shrink-0", st.dot)}
                      />
                      <span className="font-medium truncate">{e.title}</span>
                    </div>
                    {!e.allDay && e.startTime && (
                      <div className="text-[10px] opacity-80 flex items-center gap-1 mt-0.5">
                        <Clock className="h-2.5 w-2.5" /> {e.startTime}
                        {e.endTime ? ` – ${e.endTime}` : ""}
                      </div>
                    )}
                    {e.description && (
                      <div className="text-[10px] opacity-70 truncate">
                        {e.description}
                      </div>
                    )}
                  </button>
                );
              })}
              {dayEvents.length === 0 && (
                <div className="text-[10px] text-muted-foreground/60 italic">
                  No events
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------- Day View ----------
export function DayView({
  cursor,
  events,
  holidayMap,
  isOfficeOpen,
  clinicianWorkingDays,
  clinicianDaySchedule,
  onEditEvent,
}: {
  cursor: Date;
  events: CalendarEvent[];
  holidayMap: Map<string, string>;
  isOfficeOpen: (d: Date) => boolean;
  clinicianWorkingDays?: Record<string, boolean>;
  clinicianDaySchedule?: Record<string, { availability?: string[] }>;
  onEditEvent: (e: CalendarEvent) => void;
}) {
  const open = isOfficeOpen(cursor);
  const dateStr = format(cursor, "yyyy-MM-dd");
  const holiday = holidayMap.get(dateStr);
  const dayEvents = eventsForDate(events, cursor);
  const dayName = DAY_NAMES[cursor.getDay()];
  const isWorkDay = clinicianWorkingDays
    ? !!clinicianWorkingDays[dayName]
    : false;
  const sched = clinicianDaySchedule?.[dayName];
  const availability = sched?.availability;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="lg:col-span-1 space-y-3">
        <div
          className={cn(
            "rounded-lg border p-4",
            open ? "border-border bg-card" : "border-border bg-muted/30",
          )}
        >
          <div className="text-sm text-muted-foreground">
            {format(cursor, "EEEE")}
          </div>
          <div className="text-2xl font-bold">
            {format(cursor, "MMMM d, yyyy")}
          </div>
          {holiday && (
            <div className="mt-2 text-sm text-red-600 font-medium">
              {holiday} — Office Closed
            </div>
          )}
          {!open && !holiday && (
            <div className="mt-2 text-sm text-muted-foreground">
              Office Closed
            </div>
          )}
          {open && (
            <div className="mt-2 text-sm text-green-700">Office Open</div>
          )}
        </div>

        {clinicianWorkingDays && (
          <div className="rounded-lg border border-border p-4 bg-card">
            <div className="text-sm font-semibold mb-2">My Schedule</div>
            {isWorkDay ? (
              availability ? (
                <div className="space-y-1">
                  {availability.map((s, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between text-xs"
                    >
                      <span className="text-muted-foreground">
                        {SLOT_TIMES[i]}
                      </span>
                      <span
                        className={cn(
                          "font-medium capitalize",
                          s === "appointment" && "text-green-700",
                          s === "off" && "text-muted-foreground",
                          s === "break" && "text-blue-700",
                          s === "blocked" && "text-red-700",
                          s === "admin" && "text-purple-700",
                          s === "office-hours" && "text-amber-700",
                        )}
                      >
                        {s === "appointment"
                          ? "Appointment"
                          : s === "office-hours"
                            ? "Office Hours"
                            : s}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-sm text-blue-700">Scheduled work day</div>
              )
            ) : (
              <div className="text-sm text-muted-foreground">
                Not scheduled to work
              </div>
            )}
          </div>
        )}
      </div>

      <div className="lg:col-span-2">
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="text-sm font-semibold mb-3">Events on this day</div>
          {dayEvents.length === 0 ? (
            <div className="text-sm text-muted-foreground italic py-8 text-center">
              No events scheduled
            </div>
          ) : (
            <div className="space-y-2">
              {dayEvents.map((e) => {
                const st = CATEGORY_STYLES[e.category];
                return (
                  <button
                    key={e.id}
                    onClick={() => onEditEvent(e)}
                    className={cn(
                      "w-full text-left p-3 rounded-lg border",
                      st.bg,
                    )}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2">
                        <span className={cn("h-3 w-3 rounded-full", st.dot)} />
                        <span className={cn("font-semibold", st.text)}>
                          {e.title}
                        </span>
                      </div>
                      <span
                        className={cn(
                          "text-xs px-1.5 py-0.5 rounded bg-white/60",
                          st.text,
                        )}
                      >
                        {st.label}
                      </span>
                    </div>
                    {!e.allDay && (e.startTime || e.endTime) && (
                      <div
                        className={cn(
                          "text-xs mt-1 flex items-center gap-1",
                          st.text,
                        )}
                      >
                        <Clock className="h-3 w-3" />
                        {e.allDay
                          ? "All day"
                          : `${e.startTime || ""}${e.startTime && e.endTime ? " – " : ""}${e.endTime || ""}`}
                      </div>
                    )}
                    {e.allDay && (
                      <div className={cn("text-xs mt-1", st.text)}>All day</div>
                    )}
                    {e.description && (
                      <div className="text-xs mt-1 text-muted-foreground">
                        {e.description}
                      </div>
                    )}
                    {recurrenceLabel(e) && (
                      <div className="text-[10px] mt-1 text-muted-foreground/80 italic">
                        ↻ {recurrenceLabel(e)}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
