// EventEditor — modal for admins to create/edit/delete calendar events.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  CalendarEvent,
  CATEGORY_STYLES,
  RECURRENCE_LABELS,
  RecurrenceRule,
} from "@/lib/calendarEventTypes";
import { X, Clock, Trash2, Repeat } from "lucide-react";

export function EventEditor({
  event,
  isAdmin,
  onSave,
  onDelete,
  onClose,
}: {
  event: CalendarEvent;
  isAdmin: boolean;
  onSave: (e: CalendarEvent) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<CalendarEvent>(event);
  const [saving, setSaving] = useState(false);

  const update = (patch: Partial<CalendarEvent>) =>
    setForm({ ...form, ...patch });

  const submit = () => {
    if (!form.title.trim()) return;
    setSaving(true);
    onSave(form);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-card rounded-lg border border-border shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h3 className="font-semibold">
            {event.title ? "Edit Event" : "New Event"}
          </h3>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="text-sm font-medium block mb-1">Title *</label>
            <input
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              value={form.title}
              disabled={!isAdmin}
              onChange={(e) => update({ title: e.target.value })}
              placeholder="Event title"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium block mb-1">
                Start Date *
              </label>
              <input
                type="date"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                value={form.date}
                disabled={!isAdmin}
                onChange={(e) => update({ date: e.target.value })}
              />
            </div>
            <div>
              <label className="text-sm font-medium block mb-1">
                End Date (optional)
              </label>
              <input
                type="date"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                value={form.endDate || ""}
                disabled={!isAdmin}
                onChange={(e) => update({ endDate: e.target.value })}
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="allday"
              checked={form.allDay}
              disabled={!isAdmin}
              onChange={(e) => update({ allDay: e.target.checked })}
            />
            <label htmlFor="allday" className="text-sm font-medium">
              All day
            </label>
          </div>
          {!form.allDay && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium block mb-1">
                  Start Time
                </label>
                <input
                  type="time"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  value={form.startTime || ""}
                  disabled={!isAdmin}
                  onChange={(e) => update({ startTime: e.target.value })}
                />
              </div>
              <div>
                <label className="text-sm font-medium block mb-1">
                  End Time
                </label>
                <input
                  type="time"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  value={form.endTime || ""}
                  disabled={!isAdmin}
                  onChange={(e) => update({ endTime: e.target.value })}
                />
              </div>
            </div>
          )}
          <div>
            <label className="text-sm font-medium block mb-1">Category</label>
            <select
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              value={form.category}
              disabled={!isAdmin}
              onChange={(e) =>
                update({
                  category: e.target.value as CalendarEvent["category"],
                })
              }
            >
              {Object.entries(CATEGORY_STYLES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-sm font-medium block mb-1">
              Description
            </label>
            <textarea
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm min-h-[60px]"
              value={form.description || ""}
              disabled={!isAdmin}
              onChange={(e) => update({ description: e.target.value })}
              placeholder="Optional details"
            />
          </div>
          {isAdmin && (
            <div className="rounded-md border border-border bg-muted/30 p-3 space-y-3">
              <div className="flex items-center gap-2">
                <Repeat className="w-4 h-4 text-muted-foreground" />
                <label className="text-sm font-medium">Recurrence</label>
              </div>
              <select
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                value={form.recurrence || "none"}
                onChange={(e) =>
                  update({
                    recurrence: e.target.value as RecurrenceRule,
                    recurrenceEndDate:
                      e.target.value === "none"
                        ? undefined
                        : form.recurrenceEndDate,
                  })
                }
              >
                {(Object.keys(RECURRENCE_LABELS) as RecurrenceRule[]).map(
                  (k) => (
                    <option key={k} value={k}>
                      {RECURRENCE_LABELS[k]}
                    </option>
                  ),
                )}
              </select>
              {form.recurrence && form.recurrence !== "none" && (
                <div>
                  <label className="text-xs font-medium block mb-1">
                    Repeat until (optional)
                  </label>
                  <input
                    type="date"
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                    value={form.recurrenceEndDate || ""}
                    onChange={(e) =>
                      update({
                        recurrenceEndDate: e.target.value || undefined,
                      })
                    }
                  />
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Leave blank to repeat indefinitely.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center justify-between border-t border-border px-5 py-3">
          <div>
            {isAdmin && event.title && (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => onDelete(event.id)}
              >
                <Trash2 className="h-4 w-4 mr-1" /> Delete
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            {isAdmin && (
              <Button
                size="sm"
                onClick={submit}
                disabled={saving || !form.title.trim()}
              >
                {saving ? "Saving..." : "Save Event"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
