// Admins enter short visits the same way clinicians do on their weekly wrap-ups:
// client initials, date, and duration (30 or 45 minutes).
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { parseISO, format as dateFnsFormat } from "date-fns";
import {
  ClinicianProfile,
  ShortVisitDetail,
  saveManualShortVisitDetail,
  deleteManualShortVisitDetail,
} from "@/lib/calculations";

const parseISODate = (s: string) => {
  try {
    return parseISO(s);
  } catch {
    return new Date(s);
  }
};

const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function ManualShortVisitsEditor({
  clinicians,
  manualShortVisitDetails,
  onChanged,
}: {
  clinicians: ClinicianProfile[];
  manualShortVisitDetails: ShortVisitDetail[];
  onChanged: () => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [newEntry, setNewEntry] = useState<{
    clinicianName: string;
    clientIdentifier: string;
    date: string;
    duration: "30 minutes" | "45 minutes";
  }>({
    clinicianName: "",
    clientIdentifier: "",
    date: "",
    duration: "30 minutes",
  });

  const handleAdd = async () => {
    if (!newEntry.clinicianName || !newEntry.clientIdentifier || !newEntry.date)
      return;
    const date = new Date(newEntry.date);
    const detail: ShortVisitDetail = {
      id: "manual_" + Math.random().toString(36).substr(2, 9),
      clinicianName: newEntry.clinicianName,
      clientIdentifier: newEntry.clientIdentifier.toUpperCase(),
      date: newEntry.date,
      duration: newEntry.duration,
      month: date.getMonth(),
      year: date.getFullYear(),
      source: "manual",
    };
    await saveManualShortVisitDetail(detail);
    onChanged();
    setNewEntry({
      clinicianName: "",
      clientIdentifier: "",
      date: "",
      duration: "30 minutes",
    });
    setShowForm(false);
  };

  const handleRemove = async (id: string) => {
    await deleteManualShortVisitDetail(id);
    onChanged();
  };

  // Group by clinician for display
  const grouped = manualShortVisitDetails.reduce(
    (acc, v) => {
      if (!acc[v.clinicianName]) acc[v.clinicianName] = [];
      acc[v.clinicianName].push(v);
      return acc;
    },
    {} as Record<string, ShortVisitDetail[]>,
  );

  return (
    <div className="space-y-4">
      {!showForm ? (
        <Button onClick={() => setShowForm(true)} size="sm">
          <Plus className="h-4 w-4 mr-1" /> Add Manual Short Visit
        </Button>
      ) : (
        <div className="border rounded-lg p-4 space-y-3 bg-muted/30">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label className="text-sm">Clinician</Label>
              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={newEntry.clinicianName}
                onChange={(e) =>
                  setNewEntry({ ...newEntry, clinicianName: e.target.value })
                }
              >
                <option value="">Select clinician…</option>
                {clinicians
                  .filter((c) => c.isActive !== false)
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-sm">Client Initials</Label>
              <Input
                placeholder="e.g., AB"
                maxLength={4}
                value={newEntry.clientIdentifier}
                onChange={(e) =>
                  setNewEntry({
                    ...newEntry,
                    clientIdentifier: e.target.value.toUpperCase(),
                  })
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-sm">Date of Visit</Label>
              <Input
                type="date"
                value={newEntry.date}
                onChange={(e) =>
                  setNewEntry({ ...newEntry, date: e.target.value })
                }
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-sm">Duration</Label>
            <div className="flex gap-2">
              <Button
                type="button"
                variant={
                  newEntry.duration === "30 minutes" ? "default" : "outline"
                }
                size="sm"
                onClick={() =>
                  setNewEntry({ ...newEntry, duration: "30 minutes" })
                }
              >
                30 minutes (0.5 visit)
              </Button>
              <Button
                type="button"
                variant={
                  newEntry.duration === "45 minutes" ? "default" : "outline"
                }
                size="sm"
                onClick={() =>
                  setNewEntry({ ...newEntry, duration: "45 minutes" })
                }
              >
                45 minutes (0.75 visit)
              </Button>
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowForm(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={
                !newEntry.clinicianName ||
                !newEntry.clientIdentifier ||
                !newEntry.date
              }
            >
              Add
            </Button>
          </div>
        </div>
      )}

      {manualShortVisitDetails.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-4">
          No manual short visits added.
        </p>
      ) : (
        <div className="space-y-3">
          {Object.entries(grouped)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([name, visits]) => (
              <div key={name} className="border rounded-md">
                <div className="px-3 py-2 bg-muted/50 font-medium text-sm border-b">
                  {name}
                </div>
                <div className="divide-y">
                  {visits
                    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
                    .map((v) => (
                      <div
                        key={v.id}
                        className="flex items-center justify-between px-3 py-2"
                      >
                        <div className="text-sm">
                          <span className="font-medium">
                            {v.clientIdentifier}
                          </span>
                          <span className="text-muted-foreground ml-2">
                            {v.date
                              ? dateFnsFormat(
                                  parseISODate(v.date),
                                  "MMM d, yyyy",
                                )
                              : `${monthNames[v.month]} ${v.year}`}
                          </span>
                          <Badge variant="outline" className="ml-2 text-xs">
                            {v.duration}
                          </Badge>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemove(v.id)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    ))}
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
