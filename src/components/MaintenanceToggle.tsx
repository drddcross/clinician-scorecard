import { useEffect, useState } from "react";
import { Wrench } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getMaintenance, setMaintenance } from "@/lib/maintenance";

// Admin control to toggle maintenance mode. When ON, clinicians see the
// branded maintenance page instead of the app. Admins always bypass.
// Persists to localStorage (instant, works offline) and broadcasts a
// storage event so other open tabs update live.
const MaintenanceToggle = () => {
  const [enabled, setEnabled] = useState<boolean>(
    () => getMaintenance().enabled,
  );
  const [message, setMessage] = useState<string>(
    () => getMaintenance().message,
  );

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === "cacts_maintenance" ||
        e.key === "cacts_maintenance_message"
      ) {
        const s = getMaintenance();
        setEnabled(s.enabled);
        setMessage(s.message);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    setMaintenance(next, message);
  };

  const saveMessage = (val: string) => {
    setMessage(val);
    setMaintenance(enabled, val);
  };

  return (
    <Card className={enabled ? "border-amber-500/50" : undefined}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wrench className="h-5 w-5" /> Maintenance Mode
        </CardTitle>
        <CardDescription>
          Show a branded "under maintenance" page to clinicians while you work
          on the site. Admins always have full access.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between max-w-md">
          <div>
            <Label className="text-base">Enable Maintenance Page</Label>
            <p className="text-sm text-muted-foreground mt-1">
              When on, clinicians see the maintenance screen instead of their
              scorecard.
            </p>
          </div>
          <Button
            variant={enabled ? "default" : "outline"}
            size="sm"
            onClick={toggle}
            className={`w-24 ${enabled ? "bg-amber-600 hover:bg-amber-700" : ""}`}
          >
            {enabled ? "On" : "Off"}
          </Button>
        </div>

        <div className="max-w-md">
          <Label className="text-sm">Maintenance Message</Label>
          <p className="text-xs text-muted-foreground mb-2">
            Shown to clinicians on the maintenance page. Leave blank for the
            default message.
          </p>
          <Textarea
            value={message}
            onChange={(e) => saveMessage(e.target.value)}
            placeholder="We're making a few improvements to your scorecard. Please check back shortly."
            rows={3}
          />
        </div>

        {enabled && (
          <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
            Maintenance mode is <strong>ON</strong>. Clinicians currently
            visiting the site see the maintenance page. Turn it off when you're
            done.
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default MaintenanceToggle;
