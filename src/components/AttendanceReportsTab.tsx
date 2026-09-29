// AttendanceReportsTab — the "Upload Attendance Reports" tab extracted from
// AdminDashboard so the (very large) dashboard file stays editable. Owns all
// upload/sync state and handlers. The "Sync All to SharePoint" button sits to
// the left of the "Upload New Document" button so an admin can make their
// local copy the master copy for every other admin.
import { useRef, useState } from "react";
import {
  ClinicianProfile,
  MonthlyVisitLog,
  ImportedDocument,
  GlobalSettings,
  saveClinicianAsync,
  deleteImportAsync,
  deleteLogAsync,
  saveLogAsync,
  invalidateAllCaches,
} from "@/lib/calculations";
import { saveAndSyncReport } from "@/lib/importSync";
import {
  ReportViewerDialog,
  ReportSyncButton,
  SyncAllReportsButton,
  computeReportDates,
  reportRangeLabel,
} from "@/components/ReportSyncBundle";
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
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { FileText, Upload, Eye, Trash2 } from "lucide-react";
import Papa from "papaparse";
import { parseISO } from "date-fns";

const parseISODate = (s: string) => {
  try {
    return parseISO(s);
  } catch {
    return new Date(s);
  }
};

interface AttendanceReportsTabProps {
  clinicians: ClinicianProfile[];
  setClinicians: React.Dispatch<React.SetStateAction<ClinicianProfile[]>>;
  logs: MonthlyVisitLog[];
  setLogs: React.Dispatch<React.SetStateAction<MonthlyVisitLog[]>>;
  imports: ImportedDocument[];
  setImports: React.Dispatch<React.SetStateAction<ImportedDocument[]>>;
  settings: GlobalSettings;
  isLoading: boolean;
  onAddClinician: (name: string) => void;
}

export function AttendanceReportsTab({
  clinicians,
  setClinicians,
  logs,
  setLogs,
  imports,
  setImports,
  settings,
  isLoading,
  onAddClinician,
}: AttendanceReportsTabProps) {
  const currentDate = new Date();
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [uploadMonth, setUploadMonth] = useState<number>(
    currentDate.getMonth(),
  );
  const [uploadYear, setUploadYear] = useState<number>(
    currentDate.getFullYear(),
  );
  const [uploadDateRange, setUploadDateRange] = useState<
    "last" | "this" | "custom"
  >("last");
  const [uploadCustomStart, setUploadCustomStart] = useState<string>("");
  const [uploadCustomEnd, setUploadCustomEnd] = useState<string>("");
  const [managingDoc, setManagingDoc] = useState<ImportedDocument | null>(null);
  const [viewingDoc, setViewingDoc] = useState<ImportedDocument | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const persistClinicians = (list: ClinicianProfile[]) => {
    localStorage.setItem("cacts_clinicians", JSON.stringify(list));
    invalidateAllCaches();
  };
  const persistLogs = (list: MonthlyVisitLog[]) => {
    localStorage.setItem("cacts_logs", JSON.stringify(list));
    invalidateAllCaches();
  };

  const processRawDataToDoc = (
    data: any[],
    filename: string,
    month: number,
    year: number,
    reportStartDate?: string,
    reportEndDate?: string,
  ) => {
    const grouped: Record<string, any> = {};
    if (data.length > 0)
      (window as any).lastImportHeaders = Object.keys(data[0]);

    data.forEach((row, index) => {
      const getVal = (searchKeys: string[]) => {
        const normalizedKeys = Object.keys(row).map((k) => ({
          original: k,
          normalized: k.toLowerCase().replace(/[^a-z0-9]/g, ""),
        }));
        for (const search of searchKeys) {
          const normSearch = search.toLowerCase().replace(/[^a-z0-9]/g, "");
          const match = normalizedKeys.find(
            (k) =>
              k.normalized === normSearch || k.normalized.includes(normSearch),
          );
          if (match) return row[match.original];
        }
        return undefined;
      };

      const clinicianName = getVal([
        "clinicianname",
        "clinician",
        "provider",
        "staff",
      ])
        ?.toString()
        .trim();
      const dateStr = getVal(["dateofservice", "date", "appointmentdate"])
        ?.toString()
        .trim();
      const status = getVal(["status", "state", "appointmentstatus"])
        ?.toString()
        .trim();
      if (!clinicianName || !status) return;

      const lowerName = clinicianName.toLowerCase();
      const lowerStatus = (status || "").toLowerCase();
      if (
        lowerName.includes("full-time") ||
        lowerName.includes("part-time") ||
        lowerName === "clinician" ||
        lowerName === "provider" ||
        lowerName === "staff name" ||
        lowerName.includes("clinicians") ||
        lowerName.includes("# clinicians") ||
        lowerName.includes("total") ||
        lowerName.includes("summary") ||
        lowerName.includes("grand total") ||
        lowerName.includes("count") ||
        lowerName.match(/^\s*\d+\s*$/) ||
        lowerName === "" ||
        lowerStatus.includes("statuses") ||
        lowerStatus.includes("status count")
      )
        return;

      let rowMonth = month;
      let rowYear = year;
      if (dateStr && !dateStr.includes("#")) {
        const date = new Date(dateStr);
        if (!isNaN(date.getTime())) {
          rowMonth = date.getMonth();
          rowYear = date.getFullYear();
        }
      }

      const key = `${clinicianName}-${rowYear}-${rowMonth}`;
      if (!grouped[key]) {
        const normalizeName = (name: string) =>
          name
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "");
        const normImportName = normalizeName(clinicianName);
        let matchedClinician = clinicians.find(
          (c) => normalizeName(c.name) === normImportName,
        );
        if (!matchedClinician) {
          matchedClinician = clinicians.find(
            (c) =>
              normalizeName(c.name).includes(normImportName) ||
              normImportName.includes(normalizeName(c.name)),
          );
        }
        grouped[key] = {
          clinicianName,
          clinicianId: matchedClinician ? matchedClinician.id : null,
          month: rowMonth,
          year: rowYear,
          show: 0,
          noShow: 0,
          cancel: 0,
          lCancel: 0,
          cCancel: 0,
        };
      }

      const normalizedStatus = status.toLowerCase().replace(/[^a-z]/g, "");
      if (normalizedStatus.includes("noshow")) grouped[key].noShow++;
      else if (normalizedStatus.includes("latecancel")) grouped[key].lCancel++;
      else if (normalizedStatus.includes("cliniciancancel"))
        grouped[key].cCancel++;
      else if (normalizedStatus.includes("cancel")) grouped[key].cancel++;
      else if (normalizedStatus.includes("show")) grouped[key].show++;
    });

    const newDoc: ImportedDocument = {
      id: "local_" + Math.random().toString(36).substr(2, 9),
      filename,
      uploadDate: new Date().toISOString(),
      month,
      year,
      reportStartDate,
      reportEndDate,
      data: Object.values(grouped),
    };
    setImports((prev) => [newDoc, ...prev]);
    setIsUploadDialogOpen(false);
    setManagingDoc(newDoc);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const updateDocData = (index: number, field: string, value: string) => {
    if (!managingDoc) return;
    const num = parseInt(value) || 0;
    setManagingDoc((prev) => {
      if (!prev) return prev;
      const nextData = [...prev.data];
      nextData[index] = { ...nextData[index], [field]: num };
      return { ...prev, data: nextData };
    });
  };

  const getComputedReportDates = () =>
    computeReportDates(
      uploadDateRange,
      uploadMonth,
      uploadYear,
      uploadCustomStart,
      uploadCustomEnd,
    );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const {
      month: m,
      year: y,
      reportStartDate,
      reportEndDate,
    } = getComputedReportDates();
    if (file.name.toLowerCase().endsWith(".csv")) {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) =>
          processRawDataToDoc(
            results.data,
            file.name,
            m,
            y,
            reportStartDate,
            reportEndDate,
          ),
      });
    } else if (file.name.toLowerCase().match(/\.xlsx?$/)) {
      try {
        const XLSX = await import("xlsx");
        const data = await file.arrayBuffer();
        const workbook = XLSX.read(data, { type: "array" });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const json = XLSX.utils.sheet_to_json(worksheet, { defval: "" });
        processRawDataToDoc(
          json,
          file.name,
          m,
          y,
          reportStartDate,
          reportEndDate,
        );
      } catch (error) {
        console.error("Error parsing Excel file:", error);
        alert(
          "Failed to parse Excel file. Please try saving as CSV or using the Paste tab.",
        );
      }
    } else {
      alert("Please upload a .csv or .xlsx file.");
    }
  };

  const handleTextPaste = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const text = e.target.value;
    if (!text.trim()) return;
    const {
      month: m,
      year: y,
      reportStartDate,
      reportEndDate,
    } = getComputedReportDates();
    Papa.parse(text, {
      header: true,
      skipEmptyLines: true,
      complete: (results) =>
        processRawDataToDoc(
          results.data,
          `Pasted Data - ${new Date().toLocaleDateString()}`,
          m,
          y,
          reportStartDate,
          reportEndDate,
        ),
    });
  };

  const saveAndSyncDoc = async () => {
    if (!managingDoc) return;
    try {
      let currentClinicians = [...clinicians];
      let docData = [...managingDoc.data];
      const normalizeName = (name: string) =>
        name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");
      for (let i = 0; i < docData.length; i++) {
        const row = docData[i];
        let matched = row.clinicianId
          ? currentClinicians.find((c) => c.id === row.clinicianId)
          : null;
        if (!matched) {
          const normName = normalizeName(row.clinicianName);
          matched =
            currentClinicians.find((c) => normalizeName(c.name) === normName) ||
            currentClinicians.find(
              (c) =>
                normalizeName(c.name).includes(normName) ||
                normName.includes(normalizeName(c.name)),
            );
        }
        if (!matched) {
          const newClinician: ClinicianProfile = {
            id: "local_" + Math.random().toString(36).substr(2, 9),
            name: row.clinicianName,
            employmentType: "Full-Time",
            workingDays: { ...settings.officeWorkDays },
            exemptHours: 0,
            adjustmentNote: null,
            hireDate: new Date("2000-01-01"),
            isActive: true,
            isAdmin: false,
            autoAdded: true,
          };
          const newId = await saveClinicianAsync(newClinician);
          if (newId) newClinician.id = newId;
          currentClinicians.push(newClinician);
          docData[i] = { ...row, clinicianId: newClinician.id };
        } else {
          docData[i] = { ...row, clinicianId: matched.id };
        }
      }
      persistClinicians(currentClinicians);
      setClinicians(currentClinicians);
      const updatedDoc = { ...managingDoc, data: docData };
      const originalDocId = managingDoc.id;
      const { nextImports, updatedLogs, affectedCombos, errors } =
        await saveAndSyncReport(
          updatedDoc,
          originalDocId,
          imports,
          logs,
          currentClinicians,
        );
      setImports(nextImports);
      localStorage.setItem("cacts_imports", JSON.stringify(nextImports));
      localStorage.setItem("cacts_logs", JSON.stringify(updatedLogs));
      invalidateAllCaches();
      setLogs(updatedLogs);
      const { toast } = await import("sonner");
      if (errors.length > 0) {
        setManagingDoc(updatedDoc);
        toast.error("Saved locally — SharePoint sync failed", {
          description: `${errors.length} item(s) failed. Others won't see this until it syncs. Fix the issue, then click "Save & Sync" again. ${errors[0]}`,
          duration: 12000,
        });
      } else {
        setManagingDoc(null);
        toast.success("Attendance report synced", {
          description: `${affectedCombos.length} clinician log(s) updated on scorecards`,
        });
      }
    } catch (err) {
      console.error("[saveAndSyncDoc] FATAL ERROR during sync:", err);
      const { toast } = await import("sonner");
      toast.error("Sync failed", { description: String(err) });
    }
  };

  const deleteDocument = (id: string) => {
    const docToDelete = imports.find((d) => d.id === id);
    if (!docToDelete) return;
    const nextImports = imports.filter((doc) => doc.id !== id);
    setImports(nextImports);
    localStorage.setItem("cacts_imports", JSON.stringify(nextImports));
    const affectedCombos = Array.from(
      new Set(
        docToDelete.data
          .filter((r) => r.clinicianId !== null)
          .map((r) => `${r.clinicianId}||${r.month}||${r.year}`),
      ),
    );
    const updatedLogs = [...logs];
    for (const combo of affectedCombos as string[]) {
      const parts = combo.split("||");
      const cId = parts[0];
      const m = parseInt(parts[1]);
      const y = parseInt(parts[2]);
      const relevantImports = nextImports
        .filter((doc) =>
          doc.data.some(
            (r) => r.clinicianId === cId && r.month === m && r.year === y,
          ),
        )
        .sort(
          (a, b) =>
            new Date(b.uploadDate).getTime() - new Date(a.uploadDate).getTime(),
        );
      const totals = { show: 0, noShow: 0, cancel: 0, lCancel: 0, cCancel: 0 };
      if (relevantImports.length > 0) {
        const latestDoc = relevantImports[0];
        latestDoc.data.forEach((row) => {
          if (row.clinicianId === cId && row.month === m && row.year === y) {
            totals.show += row.show;
            totals.noShow += row.noShow;
            totals.cancel += row.cancel;
            totals.lCancel += row.lCancel;
            totals.cCancel += row.cCancel;
          }
        });
      }
      const existingLogIndex = updatedLogs.findIndex(
        (l) => l.clinicianId === cId && l.month === m && l.year === y,
      );
      if (existingLogIndex >= 0) {
        const totalSum = Object.values(totals).reduce((a, b) => a + b, 0);
        if (totalSum === 0) {
          const logId = updatedLogs[existingLogIndex].id;
          updatedLogs.splice(existingLogIndex, 1);
          deleteLogAsync(logId).catch((e) =>
            console.error("Failed to delete log from SP", e),
          );
        } else {
          updatedLogs[existingLogIndex] = {
            ...updatedLogs[existingLogIndex],
            ...totals,
          };
          saveLogAsync(updatedLogs[existingLogIndex]);
        }
      }
    }
    persistLogs(updatedLogs);
    setLogs(updatedLogs);
    deleteImportAsync(id).catch((e) =>
      console.error("Failed to delete import from SP", e),
    );
  };

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Upload Attendance Reports</CardTitle>
            <CardDescription>
              Manage and sync imported monthly visit logs.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <SyncAllReportsButton />
            <Dialog
              open={isUploadDialogOpen}
              onOpenChange={setIsUploadDialogOpen}
            >
              <DialogTrigger asChild>
                <Button size="sm">
                  <Upload className="h-4 w-4 mr-2" /> Upload New Document
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl">
                <DialogHeader>
                  <DialogTitle>Upload Visit Logs</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 pt-4">
                  <div className="space-y-3">
                    <Label className="text-base">
                      What date range does this report cover?
                    </Label>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant={
                          uploadDateRange === "last" ? "default" : "outline"
                        }
                        size="sm"
                        onClick={() => setUploadDateRange("last")}
                      >
                        Last Month
                      </Button>
                      <Button
                        type="button"
                        variant={
                          uploadDateRange === "this" ? "default" : "outline"
                        }
                        size="sm"
                        onClick={() => setUploadDateRange("this")}
                      >
                        This Month
                      </Button>
                      <Button
                        type="button"
                        variant={
                          uploadDateRange === "custom" ? "default" : "outline"
                        }
                        size="sm"
                        onClick={() => setUploadDateRange("custom")}
                      >
                        Custom
                      </Button>
                    </div>
                    {uploadDateRange === "custom" && (
                      <div className="grid grid-cols-2 gap-4 mt-2">
                        <div className="space-y-2">
                          <Label>Start Date</Label>
                          <Input
                            type="date"
                            value={uploadCustomStart}
                            onChange={(e) =>
                              setUploadCustomStart(e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>End Date</Label>
                          <Input
                            type="date"
                            value={uploadCustomEnd}
                            onChange={(e) => setUploadCustomEnd(e.target.value)}
                          />
                        </div>
                      </div>
                    )}
                    {uploadDateRange === "last" &&
                      (() => {
                        const r = reportRangeLabel(
                          "last",
                          uploadCustomStart,
                          uploadCustomEnd,
                        );
                        return (
                          <p className="text-sm text-muted-foreground">
                            Report covers:{" "}
                            <span className="font-medium">{r.text}</span>
                            {r.note && (
                              <span className="ml-1 text-xs">({r.note})</span>
                            )}
                          </p>
                        );
                      })()}
                    {uploadDateRange === "this" &&
                      (() => {
                        const r = reportRangeLabel(
                          "this",
                          uploadCustomStart,
                          uploadCustomEnd,
                        );
                        return (
                          <p className="text-sm text-muted-foreground">
                            Report covers:{" "}
                            <span className="font-medium">{r.text}</span>
                            {r.note && (
                              <span className="ml-1 text-xs">({r.note})</span>
                            )}
                          </p>
                        );
                      })()}
                  </div>
                  <div className="space-y-2">
                    <Label>Upload or Paste Data</Label>
                    <Tabs defaultValue="upload" className="w-full">
                      <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="upload">Upload File</TabsTrigger>
                        <TabsTrigger value="paste">
                          Paste from Excel
                        </TabsTrigger>
                      </TabsList>
                      <TabsContent value="upload" className="pt-4">
                        <Input
                          type="file"
                          accept=".csv, .xlsx, .xls"
                          ref={fileInputRef}
                          onChange={handleFileUpload}
                        />
                        <p className="text-sm text-muted-foreground mt-2">
                          If Excel saved columns as "######" or truncated names
                          because they weren't autosized, the system will
                          automatically use the month/year selected above and
                          fuzzily match the clinician names!
                        </p>
                      </TabsContent>
                      <TabsContent value="paste" className="pt-4">
                        <Textarea
                          placeholder="Copy your data from Excel (including header row) and paste it here..."
                          className="min-h-[150px] font-mono text-xs"
                          onChange={handleTextPaste}
                        />
                        <p className="text-sm text-muted-foreground mt-2">
                          Pasting directly from Excel bypasses any CSV
                          formatting issues. Make sure to include the header
                          row!
                        </p>
                      </TabsContent>
                    </Tabs>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Filename</TableHead>
                <TableHead>Upload Date</TableHead>
                <TableHead>Report Period</TableHead>
                <TableHead>Rows</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {imports.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="text-center py-6 text-muted-foreground"
                  >
                    No documents uploaded yet.
                  </TableCell>
                </TableRow>
              ) : (
                imports
                  .sort(
                    (a, b) =>
                      new Date(b.uploadDate).getTime() -
                      new Date(a.uploadDate).getTime(),
                  )
                  .map((doc) => (
                    <TableRow key={doc.id}>
                      <TableCell className="font-medium flex items-center gap-2">
                        <FileText className="h-4 w-4 text-muted-foreground" />
                        {doc.filename}
                      </TableCell>
                      <TableCell>
                        {new Date(doc.uploadDate).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        {doc.reportStartDate && doc.reportEndDate
                          ? `${parseISODate(doc.reportStartDate).toLocaleDateString()} – ${parseISODate(doc.reportEndDate).toLocaleDateString()}`
                          : new Date(doc.year, doc.month).toLocaleString(
                              "default",
                              { month: "short", year: "numeric" },
                            )}
                      </TableCell>
                      <TableCell>{doc.data.length}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setViewingDoc(doc)}
                        >
                          <Eye className="h-4 w-4 mr-1" /> View
                        </Button>
                        {doc.id?.startsWith("local_") ||
                        (doc as any).syncFailed ? (
                          <ReportSyncButton
                            doc={doc}
                            imports={imports}
                            logs={logs}
                            clinicians={clinicians}
                            onSynced={(n) => setImports(n)}
                          />
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setManagingDoc(doc)}
                          >
                            Manage & Sync
                          </Button>
                        )}
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="ml-2"
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-48 p-3">
                            <p className="text-sm font-medium mb-3">
                              Delete this document?
                            </p>
                            <div className="flex justify-end gap-2">
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => deleteDocument(doc.id)}
                              >
                                Confirm
                              </Button>
                            </div>
                          </PopoverContent>
                        </Popover>
                      </TableCell>
                    </TableRow>
                  ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog
        open={managingDoc !== null}
        onOpenChange={(open) => !open && setManagingDoc(null)}
      >
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>Manage Document: {managingDoc?.filename}</DialogTitle>
          </DialogHeader>
          {managingDoc && (
            <div className="flex-1 overflow-hidden flex flex-col pt-4">
              <div className="border rounded-lg overflow-hidden flex-1 overflow-y-auto">
                <Table>
                  <TableHeader className="sticky top-0 bg-background z-10">
                    <TableRow>
                      <TableHead>Clinician</TableHead>
                      <TableHead className="text-right w-24">Show</TableHead>
                      <TableHead className="text-right w-24">No Show</TableHead>
                      <TableHead className="text-right w-24">Cancel</TableHead>
                      <TableHead className="text-right w-24">
                        L-Cancel
                      </TableHead>
                      <TableHead className="text-right w-24">
                        C-Cancel
                      </TableHead>
                      <TableHead className="w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {managingDoc.data.map((row, i) => (
                      <TableRow
                        key={i}
                        className={!row.clinicianId ? "bg-destructive/10" : ""}
                      >
                        <TableCell className="font-medium align-top pt-4">
                          {row.clinicianName}
                          {!row.clinicianId && (
                            <div className="mt-2 flex items-center gap-2">
                              <span className="block text-xs text-destructive font-bold">
                                Not found
                              </span>
                              <Button
                                size="sm"
                                variant="default"
                                className="h-6 text-xs px-2"
                                onClick={() =>
                                  onAddClinician(row.clinicianName)
                                }
                              >
                                Add Clinician
                              </Button>
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-right align-top pt-3">
                          <Input
                            type="number"
                            className="w-16 h-8 text-right ml-auto"
                            value={row.show}
                            onChange={(e) =>
                              updateDocData(i, "show", e.target.value)
                            }
                          />
                        </TableCell>
                        <TableCell className="text-right align-top pt-3">
                          <Input
                            type="number"
                            className="w-16 h-8 text-right ml-auto"
                            value={row.noShow}
                            onChange={(e) =>
                              updateDocData(i, "noShow", e.target.value)
                            }
                          />
                        </TableCell>
                        <TableCell className="text-right align-top pt-3">
                          <Input
                            type="number"
                            className="w-16 h-8 text-right ml-auto"
                            value={row.cancel}
                            onChange={(e) =>
                              updateDocData(i, "cancel", e.target.value)
                            }
                          />
                        </TableCell>
                        <TableCell className="text-right align-top pt-3">
                          <Input
                            type="number"
                            className="w-16 h-8 text-right ml-auto"
                            value={row.lCancel}
                            onChange={(e) =>
                              updateDocData(i, "lCancel", e.target.value)
                            }
                          />
                        </TableCell>
                        <TableCell className="text-right align-top pt-3">
                          <Input
                            type="number"
                            className="w-16 h-8 text-right ml-auto"
                            value={row.cCancel}
                            onChange={(e) =>
                              updateDocData(i, "cCancel", e.target.value)
                            }
                          />
                        </TableCell>
                        <TableCell className="align-top pt-3">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() =>
                              setManagingDoc((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      data: prev.data.filter(
                                        (_, idx) => idx !== i,
                                      ),
                                    }
                                  : prev,
                              )
                            }
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <DialogFooter className="mt-4 flex-col sm:flex-row items-center gap-2 shrink-0">
                {managingDoc.data.some((p) => !p.clinicianId) && (
                  <span className="text-sm text-amber-600 font-medium mr-auto">
                    Unmatched clinicians will be automatically created.
                  </span>
                )}
                <Button
                  onClick={saveAndSyncDoc}
                  disabled={managingDoc.data.length === 0 || isLoading}
                >
                  Save & Sync to Scorecard
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ReportViewerDialog
        doc={viewingDoc}
        onClose={() => setViewingDoc(null)}
        onEditSync={(d) => setManagingDoc(d)}
      />
    </>
  );
}
