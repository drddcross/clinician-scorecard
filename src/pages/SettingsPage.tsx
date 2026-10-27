// SettingsPage — Super Admin only. Manage MyCACTS users: their MyCACTS role,
// which apps they can access, and their per-app role/access level.
import { useState } from "react";
import { useMyCacts } from "@/hooks/useMyCacts";
import { useUser } from "@/lib/userContext";
import {
  MyCactsSettings,
  MyCactsUser,
  MyCactsRole,
  AppAccessLevel,
  MYCACTS_APPS,
  genId,
} from "@/lib/mycacts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Users, UserPlus, Trash2, Pencil, Shield } from "lucide-react";
import { toast } from "sonner";

const ROLES: MyCactsRole[] = ["Super Admin", "Staff", "Clinician"];
const ACCESS_LEVELS: AppAccessLevel[] = ["Admin", "User", "None"];

export default function SettingsPage() {
  const { settings, saveSettings, isSuperAdmin } = useMyCacts();
  const { userEmail } = useUser();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<MyCactsUser | null>(null);

  const openAdd = () => {
    setEditing(null);
    setDialogOpen(true);
  };
  const openEdit = (u: MyCactsUser) => {
    setEditing(u);
    setDialogOpen(true);
  };

  const persist = async (next: MyCactsSettings) => {
    await saveSettings(next);
  };

  const handleDelete = async (id: string) => {
    if (id === userEmail) {
      toast.error("You can't delete your own account.");
      return;
    }
    const next: MyCactsSettings = {
      ...settings,
      users: settings.users.filter((u) => u.id !== id),
    };
    await persist(next);
    toast.success("User removed.");
  };

  if (!isSuperAdmin) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          <Shield className="h-8 w-8 mx-auto mb-2 opacity-40" />
          You need Super Admin access to manage MyCACTS users.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Users className="h-6 w-6" /> MyCACTS Settings
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Manage users, their MyCACTS role, and per-app access.
          </p>
        </div>
        <Button onClick={openAdd}>
          <UserPlus className="h-4 w-4 mr-2" /> Add User
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Users ({settings.users.length})</CardTitle>
          <CardDescription>
            Each user has a MyCACTS role and per-app access. Super Admins
            implicitly get Admin access to every app.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {settings.users.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              No users yet. Click "Add User" to create the first one.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>MyCACTS Role</TableHead>
                  <TableHead>App Access</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {settings.users.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell className="font-medium">{u.name}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {u.email}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          u.mycactsRole === "Super Admin"
                            ? "bg-primary/10 text-primary border-primary/30"
                            : ""
                        }
                      >
                        {u.mycactsRole}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {MYCACTS_APPS.map((app) => {
                          const lvl = u.appAccess[app.id] || "None";
                          if (lvl === "None") return null;
                          return (
                            <Badge
                              key={app.id}
                              variant="secondary"
                              className="text-[10px]"
                            >
                              {app.name}: {lvl}
                            </Badge>
                          );
                        })}
                        {MYCACTS_APPS.every(
                          (a) => (u.appAccess[a.id] || "None") === "None",
                        ) && (
                          <span className="text-xs text-muted-foreground">
                            None
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => openEdit(u)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => handleDelete(u.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <UserDialog
        open={dialogOpen}
        editing={editing}
        onOpenChange={setDialogOpen}
        settings={settings}
        onSave={async (user) => {
          const exists = settings.users.some((u) => u.id === user.id);
          const next: MyCactsSettings = {
            ...settings,
            users: exists
              ? settings.users.map((u) => (u.id === user.id ? user : u))
              : [...settings.users, user],
          };
          await persist(next);
          toast.success(exists ? "User updated." : "User added.");
          setDialogOpen(false);
        }}
      />
    </div>
  );
}

// ── Add/Edit user dialog ────────────────────────────────────────────────
function UserDialog({
  open,
  editing,
  onOpenChange,
  settings,
  onSave,
}: {
  open: boolean;
  editing: MyCactsUser | null;
  onOpenChange: (v: boolean) => void;
  settings: MyCactsSettings;
  onSave: (u: MyCactsUser) => Promise<void>;
}) {
  const [name, setName] = useState(editing?.name || "");
  const [email, setEmail] = useState(editing?.email || "");
  const [role, setRole] = useState<MyCactsRole>(
    editing?.mycactsRole || "Staff",
  );
  const [appAccess, setAppAccess] = useState<Record<string, AppAccessLevel>>(
    editing?.appAccess || {},
  );
  const [saving, setSaving] = useState(false);

  // Reset form when dialog opens with a different user.
  const [lastEditId, setLastEditId] = useState<string | null>(null);
  if (open && editing?.id !== lastEditId) {
    setLastEditId(editing?.id || null);
    setName(editing?.name || "");
    setEmail(editing?.email || "");
    setRole(editing?.mycactsRole || "Staff");
    setAppAccess(editing?.appAccess || {});
  }

  const handleSave = async () => {
    if (!name.trim() || !email.trim()) {
      toast.error("Name and email are required.");
      return;
    }
    // Prevent duplicate emails (except the one being edited).
    const dup = settings.users.find(
      (u) =>
        u.email.toLowerCase().trim() === email.toLowerCase().trim() &&
        u.id !== editing?.id,
    );
    if (dup) {
      toast.error("A user with that email already exists.");
      return;
    }
    setSaving(true);
    const user: MyCactsUser = {
      id: editing?.id || genId("user"),
      name: name.trim(),
      email: email.trim(),
      mycactsRole: role,
      appAccess: { ...appAccess },
      createdAt: editing?.createdAt || new Date().toISOString(),
    };
    await onSave(user);
    setSaving(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit User" : "Add User"}</DialogTitle>
          <DialogDescription>
            Set the MyCACTS role and per-app access for this user.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label>Name</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
            />
          </div>
          <div className="space-y-2">
            <Label>Email</Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@cactscounseling.com"
            />
          </div>
          <div className="space-y-2">
            <Label>MyCACTS Role</Label>
            <Select
              value={role}
              onValueChange={(v) => setRole(v as MyCactsRole)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Super Admins can manage users and edit the site through Settings.
            </p>
          </div>

          <div className="space-y-2 pt-2">
            <Label>App Access</Label>
            <div className="space-y-2 rounded-lg border border-border p-3">
              {MYCACTS_APPS.map((app) => (
                <div
                  key={app.id}
                  className="flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{app.name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {app.description}
                    </p>
                  </div>
                  <Select
                    value={appAccess[app.id] || "None"}
                    onValueChange={(v) =>
                      setAppAccess((prev) => ({
                        ...prev,
                        [app.id]: v as AppAccessLevel,
                      }))
                    }
                  >
                    <SelectTrigger className="w-28">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ACCESS_LEVELS.map((lvl) => (
                        <SelectItem key={lvl} value={lvl}>
                          {lvl}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              "None" hides the app from this user's dashboard. Super Admins
              always get Admin access to every app.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : editing ? "Save Changes" : "Add User"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
