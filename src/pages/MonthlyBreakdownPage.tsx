// MonthlyBreakdownPage — independent page for the monthly visit log table.
import { useState, Fragment } from "react";
import { useClinicianData } from "@/hooks/useClinicianData";
import {
  saveManualShortVisitDetail,
  deleteManualShortVisitDetail,
} from "@/hooks/useClinicianData";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { format as dateFnsFormat } from "date-fns";
import { ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import type { ShortVisitDetail } from "@/lib/calculations";

const monthNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export default function MonthlyBreakdownPage() {
  const {
    profile,
    stats,
    loading,
    fyBounds,
    clinicianLogs,
    getShortVisitsForMonth,
    reloadShortVisits,
    effectiveRole,
  } = useClinicianData();

  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());
  const [showShortVisitDialog, setShowShortVisitDialog] = useState(false);
  const [editingMonth, setEditingMonth] = useState<{
    month: number;
    year: number;
  } | null>(null);
  const [newShortVisit, setNewShortVisit] = useState<Partial<ShortVisitDetail>>(
    {
      clientIdentifier: "",
      date: "",
      duration: "30 minutes",
    },
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!profile || !stats) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        No clinician profile found.
      </div>
    );
  }

  const toggleMonth = (key: string) => {
    setExpandedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleAddShortVisit = async () => {
    if (
      !profile ||
      !editingMonth ||
      !newShortVisit.clientIdentifier ||
      !newShortVisit.date
    )
      return;
    const dateStr = newShortVisit.date;
    const date = new Date(dateStr);
    const detail: ShortVisitDetail = {
      id: "manual_" + Math.random().toString(36).substr(2, 9),
      clinicianName: profile.name,
      clientIdentifier: newShortVisit.clientIdentifier,
      date: dateStr,
      duration:
        (newShortVisit.duration as "30 minutes" | "45 minutes") || "30 minutes",
      month: editingMonth.month,
      year: editingMonth.year,
      source: "manual",
    };
    await saveManualShortVisitDetail(detail);
    await reloadShortVisits();
    setShowShortVisitDialog(false);
    setNewShortVisit({
      clientIdentifier: "",
      date: "",
      duration: "30 minutes",
    });
    const { toast } = await import("sonner");
    toast.success("Short visit added", {
      description: `${detail.clientIdentifier} — ${detail.duration} on ${dateFnsFormat(date, "MMM d, yyyy")}`,
    });
  };

  const handleDeleteShortVisit = async (detail: ShortVisitDetail) => {
    if (detail.source === "weekly-wrapup") return;
    await deleteManualShortVisitDetail(detail.id);
    await reloadShortVisits();
    const { toast } = await import("sonner");
    toast.success("Short visit removed");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Monthly Breakdown</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Visit logs for {fyBounds.name}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Monthly Breakdown</CardTitle>
          <CardDescription>
            Short visits reduce the total: 30 min = 0.5 visit, 45 min = 0.75
            visit (a full visit = 60 min). Click a month row to see short visit
            details.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8"></TableHead>
                <TableHead>Month</TableHead>
                <TableHead className="text-right">Show</TableHead>
                <TableHead className="text-right">No Show</TableHead>
                <TableHead className="text-right">Cancel</TableHead>
                <TableHead className="text-right">L-Cancel</TableHead>
                <TableHead className="text-right">C-Cancel</TableHead>
                <TableHead className="text-right">Short Visits</TableHead>
                <TableHead className="text-right">Adj. Total</TableHead>
                <TableHead className="text-right">Total Visits</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {clinicianLogs.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={10}
                    className="text-center text-muted-foreground py-4"
                  >
                    No logs recorded yet.
                  </TableCell>
                </TableRow>
              ) : (
                clinicianLogs
                  .sort((a, b) => b.year - a.year || b.month - a.month)
                  .map((log) => {
                    const rawTotal =
                      log.show +
                      log.noShow +
                      log.cancel +
                      log.lCancel +
                      log.cCancel;
                    const svData = getShortVisitsForMonth(log.month, log.year);
                    const shortCount = svData?.shortVisits || 0;
                    const visitEquiv = svData?.visitEquivalent || 0;
                    const adjustedTotal = Math.max(0, rawTotal - visitEquiv);
                    const rowKey = `${log.year}-${log.month}`;
                    const isExpanded = expandedMonths.has(rowKey);
                    const hasDetails = svData && svData.details.length > 0;
                    return (
                      <Fragment key={log.id}>
                        <TableRow
                          className="cursor-pointer hover:bg-muted/50"
                          onClick={() => hasDetails && toggleMonth(rowKey)}
                        >
                          <TableCell className="w-8">
                            {hasDetails && (
                              <button className="text-muted-foreground hover:text-foreground">
                                {isExpanded ? (
                                  <ChevronDown className="h-4 w-4" />
                                ) : (
                                  <ChevronRight className="h-4 w-4" />
                                )}
                              </button>
                            )}
                          </TableCell>
                          <TableCell className="font-medium">
                            {monthNames[log.month]} {log.year}
                          </TableCell>
                          <TableCell className="text-right font-semibold text-primary">
                            {log.show}
                          </TableCell>
                          <TableCell className="text-right">
                            {log.noShow}
                          </TableCell>
                          <TableCell className="text-right">
                            {log.cancel}
                          </TableCell>
                          <TableCell className="text-right">
                            {log.lCancel}
                          </TableCell>
                          <TableCell className="text-right">
                            {log.cCancel}
                          </TableCell>
                          <TableCell className="text-right text-amber-600 font-medium">
                            {shortCount}
                            {visitEquiv > 0 && (
                              <span className="text-xs text-muted-foreground ml-1">
                                (-{visitEquiv.toFixed(2)})
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right text-muted-foreground">
                            {adjustedTotal.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right font-semibold">
                            {rawTotal}
                          </TableCell>
                        </TableRow>
                        {isExpanded && hasDetails && (
                          <TableRow
                            key={`${log.id}-detail`}
                            className="bg-muted/20"
                          >
                            <TableCell colSpan={10} className="py-3">
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-sm font-medium">
                                    Short Visit Details (
                                    {svData!.details.length})
                                  </span>
                                  {effectiveRole === "Admin" && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 text-xs"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingMonth({
                                          month: log.month,
                                          year: log.year,
                                        });
                                        setNewShortVisit({
                                          clientIdentifier: "",
                                          date: `${log.year}-${String(log.month + 1).padStart(2, "0")}-01`,
                                          duration: "30 minutes",
                                        });
                                        setShowShortVisitDialog(true);
                                      }}
                                    >
                                      <Plus className="h-3 w-3 mr-1" /> Add
                                      Short Visit
                                    </Button>
                                  )}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                  {svData!.details.map((d) => (
                                    <div
                                      key={d.id}
                                      className="flex items-center justify-between border rounded-md px-3 py-2 bg-background text-sm"
                                    >
                                      <div>
                                        <span className="font-medium">
                                          {d.clientIdentifier || "—"}
                                        </span>
                                        <span className="text-muted-foreground ml-2">
                                          {d.date
                                            ? dateFnsFormat(
                                                new Date(d.date),
                                                "MMM d",
                                              )
                                            : "—"}
                                        </span>
                                        <Badge
                                          variant="outline"
                                          className="ml-2 text-xs"
                                        >
                                          {d.duration}
                                        </Badge>
                                        {d.source === "manual" && (
                                          <Badge
                                            variant="secondary"
                                            className="ml-1 text-xs"
                                          >
                                            Manual
                                          </Badge>
                                        )}
                                      </div>
                                      {effectiveRole === "Admin" &&
                                        d.source === "manual" && (
                                          <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-6 w-6"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleDeleteShortVisit(d);
                                            }}
                                          >
                                            <Trash2 className="h-3 w-3 text-destructive" />
                                          </Button>
                                        )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    );
                  })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog
        open={showShortVisitDialog}
        onOpenChange={setShowShortVisitDialog}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Add Short Visit —{" "}
              {editingMonth
                ? `${monthNames[editingMonth.month]} ${editingMonth.year}`
                : ""}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Client Initials</Label>
                <Input
                  placeholder="e.g., AB"
                  maxLength={4}
                  value={newShortVisit.clientIdentifier || ""}
                  onChange={(e) =>
                    setNewShortVisit({
                      ...newShortVisit,
                      clientIdentifier: e.target.value.toUpperCase(),
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Date</Label>
                <Input
                  type="date"
                  value={newShortVisit.date || ""}
                  onChange={(e) =>
                    setNewShortVisit({ ...newShortVisit, date: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Duration</Label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={
                    newShortVisit.duration === "30 minutes"
                      ? "default"
                      : "outline"
                  }
                  size="sm"
                  onClick={() =>
                    setNewShortVisit({
                      ...newShortVisit,
                      duration: "30 minutes",
                    })
                  }
                >
                  30 minutes (0.5 visit)
                </Button>
                <Button
                  type="button"
                  variant={
                    newShortVisit.duration === "45 minutes"
                      ? "default"
                      : "outline"
                  }
                  size="sm"
                  onClick={() =>
                    setNewShortVisit({
                      ...newShortVisit,
                      duration: "45 minutes",
                    })
                  }
                >
                  45 minutes (0.75 visit)
                </Button>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowShortVisitDialog(false)}
            >
              Cancel
            </Button>
            <Button
              onClick={handleAddShortVisit}
              disabled={!newShortVisit.clientIdentifier || !newShortVisit.date}
            >
              Add Short Visit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
