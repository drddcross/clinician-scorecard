// PtoReliefEditor — admin-only block for granting/adjusting PTO relief hours
// on a clinician's balance. Relief hours are ADDED to the available balance,
// so admins can relieve some of a negative PTO balance. Shown on the PTO
// Balance page and the Time-Off page when an admin is viewing.
import React, { useState } from "react";
import { HeartHandshake, Save, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import type { PtoReliefMap } from "@/lib/ptoRelief";
import { format, parseISO } from "date-fns";

interface Props {
  clinicianId: string;
  clinicianName: string;
  reliefMap: PtoReliefMap;
  onSaveRelief: (hours: number, note: string) => Promise<void>;
}

export const PtoReliefEditor: React.FC<Props> = ({
  clinicianId,
  clinicianName,
  reliefMap,
  onSaveRelief,
}) => {
  const existing = reliefMap[clinicianId];
  const [editing, setEditing] = useState(false);
  const [hours, setHours] = useState<string>(
    existing ? String(existing.hours) : "0",
  );
  const [note, setNote] = useState<string>(existing?.note || "");
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    const parsed = parseFloat(hours) || 0;
    setSaving(true);
    try {
      await onSaveRelief(parsed, note.trim());
      setEditing(false);
      if (parsed === 0) {
        setHours("0");
        setNote("");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HeartHandshake className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold">PTO Relief (Admin)</span>
        </div>
        {existing && !editing && (
          <Badge
            variant="outline"
            className="bg-primary/10 text-primary border-primary/30 text-xs"
          >
            {existing.hours > 0 ? "+" : ""}
            {existing.hours} hrs granted
          </Badge>
        )}
      </div>

      {!editing ? (
        <>
          <p className="text-xs text-muted-foreground">
            Grant relief hours to offset a negative PTO balance. Relief hours
            are added directly to the available balance.
          </p>
          {existing && (
            <div className="text-xs space-y-0.5 text-muted-foreground bg-card rounded-lg border border-border p-2.5">
              <p>
                <strong className="text-foreground">Current relief:</strong>{" "}
                {existing.hours} hrs
              </p>
              {existing.note && (
                <p>
                  <strong className="text-foreground">Note:</strong>{" "}
                  {existing.note}
                </p>
              )}
              {existing.grantedBy && (
                <p>
                  <strong className="text-foreground">By:</strong>{" "}
                  {existing.grantedBy}
                  {existing.grantedDate
                    ? ` on ${format(parseISO(existing.grantedDate), "MMM d, yyyy")}`
                    : ""}
                </p>
              )}
            </div>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setEditing(true)}
          >
            {existing ? "Adjust Relief" : "Grant Relief"}
          </Button>
        </>
      ) : (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Relief Hours</Label>
              <Input
                type="number"
                step="0.5"
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                placeholder="0"
                className="bg-background h-9 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Note (optional)</Label>
              <Input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Reason for relief"
                className="bg-background h-9 text-sm"
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            For {clinicianName}. Enter 0 to remove existing relief.
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              disabled={saving}
            >
              <Save className="w-4 h-4 mr-1" /> Save
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setEditing(false);
                setHours(existing ? String(existing.hours) : "0");
                setNote(existing?.note || "");
              }}
            >
              <X className="w-4 h-4 mr-1" /> Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
