// Cache-bust: v18 — auto-create SP Data column, surface sync failures
import { useState, useEffect, useRef } from "react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import {
  ClinicianProfile,
  MonthlyVisitLog,
  getClinicianStats,
  GlobalSettings,
  ImportedDocument,
  loadSettingsAsync,
  saveSettingsAsync,
  loadCliniciansAsync,
  saveClinicianAsync,
  deleteClinicianAsync,
  loadLogsAsync,
  saveLogAsync,
  deleteLogAsync,
  loadImportsAsync,
  deleteImportAsync,
  defaultSettings,
  rebuildCliniciansFromImports,
  invalidateAllCaches,
  invalidateShortVisitsCache,
  DaySchedule,
  SlotType,
  TimeOffRequest,
  loadTimeOffRequestsAsync,
  saveTimeOffRequestAsync,
  deleteTimeOffRequestAsync,
  getCurrentFiscalYearBounds,
  ManualShortVisit,
  ShortVisitDetail,
  saveManualShortVisitDetail,
  deleteManualShortVisitDetail,
} from "@/lib/calculations";
import { saveAndSyncReport } from "@/lib/importSync";
import { computeLatestReportEndDate as getLatestReportEndDate } from "@/lib/reportEndDate";
import { DailyAvailabilityEditor } from "@/components/DailyAvailabilityEditor";
import { ManualShortVisitsEditor } from "@/components/ManualShortVisitsEditor";
import {
  ReportViewerDialog,
  ReportSyncButton,
  computeReportDates,
  reportRangeLabel,
} from "@/components/ReportSyncBundle";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  Settings2,
  Plus,
  Calendar,
  Building2,
  Trash2,
  FileSpreadsheet,
  Upload,
  ExternalLink,
  FileText,
  UserMinus,
  RefreshCw,
  CalendarCheck,
  ArrowLeft,
  Eye,
} from "lucide-react";
import { useUser } from "@/lib/userContext";
import Papa from "papaparse";
import { parseISO, format as dateFnsFormat } from "date-fns";

// Helper to parse ISO date strings safely
const parseISODate = (s: string) => {
  try {
    return parseISO(s);
  } catch {
    return new Date(s);
  }
};

export default function AdminDashboard() {
  const { setLoginAsClinicianId } = useUser();
  const navigate = useNavigate();
  const currentDate = new Date();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTabParam = searchParams.get("tab");

  let currentTab = "clinicians";
  if (activeTabParam === "settings") currentTab = "settings";
  else if (activeTabParam === "documents" || activeTabParam === "reports")
    currentTab = "documents";
  else if (activeTabParam === "roster" || activeTabParam === "clinicians")
    currentTab = "clinicians";

  const [clinicians, setClinicians] = useState<ClinicianProfile[]>([]);
  const [editingClinician, setEditingClinician] =
    useState<ClinicianProfile | null>(null);
  const [managingLogsFor, setManagingLogsFor] =
    useState<ClinicianProfile | null>(null);
  const [logs, setLogs] = useState<MonthlyVisitLog[]>([]);
  const [newLog, setNewLog] = useState<Partial<MonthlyVisitLog>>({
    month: currentDate.getMonth(),
    year: currentDate.getFullYear(),
    show: 0,
    noShow: 0,
    cancel: 0,
    lCancel: 0,
    cCancel: 0,
  });
  const [isAddingClinician, setIsAddingClinician] = useState(false);
  const [newClinician, setNewClinician] = useState<Partial<ClinicianProfile>>({
    employmentType: "Full-Time",
    workingDays: {
      monday: true,
      tuesday: true,
      wednesday: true,
      thursday: true,
      friday: true,
      saturday: false,
      sunday: false,
    },
    exemptHours: 0,
    isActive: true,
    isAdmin: false,
  });

  // Global Settings State
  const [settings, setSettings] = useState<GlobalSettings>(defaultSettings);
  const [newHoliday, setNewHoliday] = useState({ date: "", name: "" });
  const [newAdmin, setNewAdmin] = useState({ name: "", email: "" });

  // CSV Import State
  const [imports, setImports] = useState<ImportedDocument[]>([]);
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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [timeOffRequests, setTimeOffRequests] = useState<TimeOffRequest[]>([]);
  const [rosterFilter, setRosterFilter] = useState<string | null>(null);
  const [viewingDoc, setViewingDoc] = useState<ImportedDocument | null>(null);

  const loadData = async (showToast = false, forceRefresh = false) => {
    setIsLoading(true);
    try {
      // 15-second safety timeout — if SharePoint is slow, render with partial data
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Data load timeout")), 15000),
      );

      // Load settings, clinicians, imports, and time-off requests in PARALLEL.
      // Logs must wait for clinicians (ID remapping depends on the clinicians cache).
      // On initial load, use cached data (5-min TTL) for speed.
      // On explicit refresh (button click), force fresh data from SharePoint.
      const [s, c, i, tor] = await Promise.race([
        Promise.all([
          loadSettingsAsync(forceRefresh).catch((e) => {
            console.error(e);
            return null;
          }),
          loadCliniciansAsync(forceRefresh).catch((e) => {
            console.error(e);
            return [] as any[];
          }),
          loadImportsAsync(forceRefresh).catch((e) => {
            console.error(e);
            return [] as any[];
          }),
          loadTimeOffRequestsAsync(forceRefresh).catch((e) => {
            console.error(e);
            return [] as any[];
          }),
        ]),
        timeoutPromise,
      ]);

      if (s) setSettings(s);

      // If clinicians came back empty, try rebuilding from imported reports
      let finalClinicians = c;
      if (c.length === 0 && i.length > 0) {
        finalClinicians = await rebuildCliniciansFromImports();
      }
      setClinicians(finalClinicians);
      setImports(i);
      setTimeOffRequests(tor);

      // NOW load logs — clinicians cache is populated so log IDs get remapped
      const l = await Promise.race([
        loadLogsAsync(forceRefresh).catch((e) => {
          console.error(e);
          return [] as any[];
        }),
        timeoutPromise,
      ]);
      setLogs(l);

      if (showToast) {
        const { toast } = await import("sonner");
        toast.success("Roster refreshed", {
          description: `${finalClinicians.length} clinicians loaded`,
        });
      }
    } catch (error) {
      console.error("Refresh failed or timed out", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRebuildRoster = async () => {
    setIsLoading(true);
    try {
      const rebuilt = await rebuildCliniciansFromImports();
      setClinicians(rebuilt);
      const { toast } = await import("sonner");
      if (rebuilt.length > 0) {
        toast.success("Roster rebuilt", {
          description: `${rebuilt.length} clinicians recovered from uploaded reports`,
        });
      } else {
        toast.error("No data to rebuild", {
          description: "Upload an attendance report first, then try again",
        });
      }
    } catch (e) {
      console.error("Rebuild failed", e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    // Use cached data on in-app navigation for speed. A true full page reload
    // clears the in-memory cache automatically, so fresh data is fetched from
    // SharePoint regardless. The "Refresh Data" button forces a fresh fetch.
    loadData(false, false);
  }, []);

  // When sidebar links to ?tab=timeoff, show the time-off requests view
  // When sidebar links to ?tab=roster, show the full clinician roster
  useEffect(() => {
    if (activeTabParam === "timeoff") {
      setRosterFilter("timeoff");
    } else if (activeTabParam === "roster") {
      setRosterFilter("all");
    }
  }, [activeTabParam]);

  // Settings: debounce save
  useEffect(() => {
    if (isLoading) return;
    const timeout = setTimeout(() => {
      saveSettingsAsync(settings);
    }, 1000);
    return () => clearTimeout(timeout);
  }, [settings, isLoading]);

  // Use the latest report end date as the "as of" date for pace calculations
  const latestReportEndDate = getLatestReportEndDate(imports);

  const cliniciansWithStats = clinicians.map((c) => {
    // Match logs by ID, with name-based fallback for ID mismatches (local_ → SP)
    const normalizeName = (n: string) =>
      n
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
    const clinicianLogs = logs.filter((l) => {
      // Primary match: by clinician ID
      if (l.clinicianId === c.id) return true;
      // Fallback 1: by stored clinician name on the log
      if (
        l.clinicianName &&
        normalizeName(l.clinicianName) === normalizeName(c.name)
      )
        return true;
      // Fallback 2: look up the clinician by the log's clinicianId and compare names
      const logClinician = clinicians.find((cc) => cc.id === l.clinicianId);
      return (
        logClinician &&
        normalizeName(logClinician.name) === normalizeName(c.name)
      );
    });
    const stats = getClinicianStats(
      c,
      clinicianLogs,
      currentDate,
      settings,
      latestReportEndDate,
    );
    return { profile: c, stats };
  });

  // Sort: Alphabetical by name
  cliniciansWithStats.sort((a, b) =>
    a.profile.name.localeCompare(b.profile.name),
  );

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "On Pace":
        return (
          <Badge className="bg-green-500 hover:bg-green-600 text-white">
            <TrendingUp className="w-3 h-3 mr-1" /> On Pace
          </Badge>
        );
      case "Off-Pace":
        return (
          <Badge variant="destructive">
            <AlertCircle className="w-3 h-3 mr-1" /> Off-Pace
          </Badge>
        );
      case "Behind":
        return (
          <Badge variant="destructive">
            <AlertCircle className="w-3 h-3 mr-1" /> Behind
          </Badge>
        );
      case "Requirement Met":
        return (
          <Badge className="bg-blue-500 hover:bg-blue-600 text-white">
            <CheckCircle2 className="w-3 h-3 mr-1" /> Met
          </Badge>
        );
      case "Onboarding":
        return (
          <Badge variant="secondary">
            <Clock className="w-3 h-3 mr-1" /> Onboarding
          </Badge>
        );
      case "Inactive":
        return (
          <Badge variant="outline" className="text-muted-foreground">
            <UserMinus className="w-3 h-3 mr-1" /> Inactive
          </Badge>
        );
      default:
        return null;
    }
  };

  // Helper: persist clinicians list to localStorage immediately and invalidate cache
  const persistClinicians = (list: ClinicianProfile[]) => {
    localStorage.setItem("cacts_clinicians", JSON.stringify(list));
    invalidateAllCaches();
  };

  // Helper: persist logs list to localStorage immediately and invalidate cache
  const persistLogs = (list: MonthlyVisitLog[]) => {
    localStorage.setItem("cacts_logs", JSON.stringify(list));
    invalidateAllCaches();
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClinician) return;

    // Clear autoAdded flag once admin has reviewed/edited the profile
    const updated = { ...editingClinician, autoAdded: false };
    await saveClinicianAsync(updated);
    setClinicians((prev) => {
      const next = prev.map((c) => (c.id === updated.id ? updated : c));
      persistClinicians(next);
      return next;
    });
    setEditingClinician(null);
  };

  const handleAddClinician = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClinician.name) return;

    const clinician: ClinicianProfile = {
      id: "local_" + Math.random().toString(36).substr(2, 9),
      name: newClinician.name,
      email: newClinician.email,
      hireDate:
        newClinician.hireDate &&
        !isNaN(new Date(newClinician.hireDate).getTime())
          ? new Date(newClinician.hireDate)
          : new Date("2000-01-01"),
      employmentType: newClinician.employmentType || "Full-Time",
      workingDays: newClinician.workingDays || {
        monday: true,
        tuesday: true,
        wednesday: true,
        thursday: true,
        friday: true,
        saturday: false,
        sunday: false,
      },
      daySchedule: newClinician.daySchedule,
      exemptHours: newClinician.exemptHours || 0,
      adjustmentNote: newClinician.adjustmentNote || null,
      isActive: newClinician.isActive !== false,
      isAdmin: newClinician.isAdmin || false,
    };

    const newId = await saveClinicianAsync(clinician);
    if (newId) clinician.id = newId;

    setClinicians((prev) => {
      const next = [...prev, clinician];
      persistClinicians(next);
      return next;
    });
    setIsAddingClinician(false);
    setNewClinician({
      employmentType: "Full-Time",
      workingDays: {
        monday: true,
        tuesday: true,
        wednesday: true,
        thursday: true,
        friday: true,
        saturday: false,
        sunday: false,
      },
      exemptHours: 0,
      isActive: true,
      isAdmin: false,
    });
  };

  const handleDeleteClinician = async (id: string) => {
    await deleteClinicianAsync(id);
    setClinicians((prev) => {
      const next = prev.filter((c) => c.id !== id);
      persistClinicians(next);
      return next;
    });
  };

  const handleAddHoliday = async () => {
    if (newHoliday.date && newHoliday.name) {
      const updated = {
        ...settings,
        holidays: [...settings.holidays, newHoliday],
      };
      await saveSettingsAsync(updated);
      setSettings(updated);
      setNewHoliday({ date: "", name: "" });
    }
  };

  const handleAddLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !managingLogsFor ||
      newLog.month === undefined ||
      newLog.year === undefined
    )
      return;

    const logEntry: MonthlyVisitLog = {
      id: "local_" + Math.random().toString(36).substr(2, 9),
      clinicianId: managingLogsFor.id,
      clinicianName: managingLogsFor.name,
      month: newLog.month,
      year: newLog.year,
      show: newLog.show || 0,
      noShow: newLog.noShow || 0,
      cancel: newLog.cancel || 0,
      lCancel: newLog.lCancel || 0,
      cCancel: newLog.cCancel || 0,
    };

    const newId = await saveLogAsync(logEntry);
    if (newId) logEntry.id = newId;

    setLogs((prev) => {
      const next = [...prev, logEntry];
      persistLogs(next);
      return next;
    });
    setNewLog({
      month: currentDate.getMonth(),
      year: currentDate.getFullYear(),
      show: 0,
      noShow: 0,
      cancel: 0,
      lCancel: 0,
      cCancel: 0,
    });
  };

  const removeLog = async (id: string) => {
    await deleteLogAsync(id);
    setLogs((prev) => {
      const next = prev.filter((l) => l.id !== id);
      persistLogs(next);
      return next;
    });
  };

  const removeHoliday = async (index: number) => {
    const updated = {
      ...settings,
      holidays: settings.holidays.filter((_, i) => i !== index),
    };
    await saveSettingsAsync(updated);
    setSettings(updated);
  };

  const handleAddAdmin = async () => {
    if (
      newAdmin.name &&
      newAdmin.email &&
      !settings.admins.some((a) => a.email === newAdmin.email)
    ) {
      const updated = {
        ...settings,
        admins: [...(settings.admins || []), newAdmin],
      };
      await saveSettingsAsync(updated);
      setSettings(updated);
      setNewAdmin({ name: "", email: "" });
    }
  };

  const removeAdmin = async (emailToRemove: string) => {
    const updated = {
      ...settings,
      admins: settings.admins.filter((admin) => admin.email !== emailToRemove),
    };
    await saveSettingsAsync(updated);
    setSettings(updated);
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

    if (data.length > 0) {
      (window as any).lastImportHeaders = Object.keys(data[0]);
    }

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

      // Skip rows with no clinician name or no status — these are empty/blank rows
      if (!clinicianName || !status) return;

      // Skip common garbage rows, headers, or summary/totals rows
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
      ) {
        // Skip totals/header rows silently
        return;
      }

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

  // Compute month, year, reportStartDate, reportEndDate from the date-range selection.
  // Delegates to the shared reportDateRange helper (single source of truth).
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
        complete: (results) => {
          processRawDataToDoc(
            results.data,
            file.name,
            m,
            y,
            reportStartDate,
            reportEndDate,
          );
        },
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
      complete: (results) => {
        processRawDataToDoc(
          results.data,
          `Pasted Data - ${new Date().toLocaleDateString()}`,
          m,
          y,
          reportStartDate,
          reportEndDate,
        );
      },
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

      // Auto-create missing clinicians or re-match stale IDs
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

      // Delegate to the focused sync helper (writes localStorage first, then SP).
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
        // Keep the dialog open so the admin can fix the cause and click
        // "Save & Sync" again to retry. Work is already saved to localStorage.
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

    // Recalculate logs for all clinician/month combos in the deleted document
    // Use || as delimiter — SharePoint GUIDs contain dashes, so splitting on "-" truncates the ID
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

      // Find the most recent remaining import for this combo (replace, not add)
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
        // We only delete/update if the log wasn't a "manual" entry (local_ prefix is used for both, but we can assume if totalSum is 0 and it was in this doc, it was an import)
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
    <div className="space-y-6 p-6 max-w-7xl mx-auto">
      <div className="flex justify-between items-center border-b pb-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Admin Dashboard</h1>
          <p className="text-muted-foreground mt-1">
            Manage clinician requirements and view organization pace.
          </p>
        </div>
      </div>

      <Tabs
        value={currentTab}
        onValueChange={(val) => setSearchParams({ tab: val })}
        className="space-y-6"
      >
        <TabsContent value="clinicians" className="space-y-6">
          {rosterFilter === null && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card
                  className="cursor-pointer hover:shadow-md transition-shadow"
                  onClick={() => setRosterFilter("onpace")}
                >
                  <CardContent className="pt-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-muted-foreground">
                          On-Pace
                        </p>
                        <p className="text-3xl font-bold text-green-600">
                          {
                            cliniciansWithStats.filter(
                              (c) => c.stats.status === "On Pace",
                            ).length
                          }
                        </p>
                      </div>
                      <div className="h-12 w-12 rounded-full bg-green-100 flex items-center justify-center">
                        <TrendingUp className="h-6 w-6 text-green-600" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
                <Card
                  className="cursor-pointer hover:shadow-md transition-shadow"
                  onClick={() => setRosterFilter("behind")}
                >
                  <CardContent className="pt-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-muted-foreground">
                          Behind / Off-Pace
                        </p>
                        <p className="text-3xl font-bold text-red-600">
                          {
                            cliniciansWithStats.filter(
                              (c) =>
                                c.stats.status === "Behind" ||
                                c.stats.status === "Off-Pace",
                            ).length
                          }
                        </p>
                      </div>
                      <div className="h-12 w-12 rounded-full bg-red-100 flex items-center justify-center">
                        <AlertCircle className="h-6 w-6 text-red-600" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
                <Card
                  className="cursor-pointer hover:shadow-md transition-shadow"
                  onClick={() => setRosterFilter("onboarding")}
                >
                  <CardContent className="pt-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-muted-foreground">
                          Onboarding
                        </p>
                        <p className="text-3xl font-bold text-blue-600">
                          {
                            cliniciansWithStats.filter(
                              (c) => c.stats.status === "Onboarding",
                            ).length
                          }
                        </p>
                      </div>
                      <div className="h-12 w-12 rounded-full bg-blue-100 flex items-center justify-center">
                        <Clock className="h-6 w-6 text-blue-600" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
                <Card
                  className="cursor-pointer hover:shadow-md transition-shadow"
                  onClick={() => setRosterFilter("timeoff")}
                >
                  <CardContent className="pt-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-muted-foreground">
                          Time-off Requests
                        </p>
                        <p className="text-3xl font-bold text-amber-600">
                          {
                            timeOffRequests.filter(
                              (r) => r.status === "Pending",
                            ).length
                          }
                        </p>
                      </div>
                      <div className="h-12 w-12 rounded-full bg-amber-100 flex items-center justify-center">
                        <CalendarCheck className="h-6 w-6 text-amber-600" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}
          {rosterFilter !== null && rosterFilter !== "timeoff" && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div className="flex items-center gap-3">
                  {rosterFilter !== null && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setRosterFilter(null)}
                    >
                      <ArrowLeft className="h-4 w-4 mr-1" /> Back
                    </Button>
                  )}
                  <div>
                    <CardTitle>
                      {rosterFilter === "onpace"
                        ? "On-Pace Clinicians"
                        : rosterFilter === "behind"
                          ? "Behind / Off-Pace Clinicians"
                          : rosterFilter === "onboarding"
                            ? "Onboarding Clinicians"
                            : "Clinician Roster"}
                    </CardTitle>
                    <CardDescription>
                      {
                        cliniciansWithStats.filter(({ stats }) => {
                          if (rosterFilter === "onpace")
                            return stats.status === "On Pace";
                          if (rosterFilter === "behind")
                            return (
                              stats.status === "Behind" ||
                              stats.status === "Off-Pace"
                            );
                          if (rosterFilter === "onboarding")
                            return stats.status === "Onboarding";
                          return true;
                        }).length
                      }{" "}
                      clinicians
                    </CardDescription>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadData(true, true)}
                    disabled={isLoading}
                  >
                    <RefreshCw
                      className={`h-4 w-4 mr-2 ${isLoading ? "animate-spin" : ""}`}
                    />{" "}
                    Refresh Data
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      setNewClinician({
                        employmentType: "Full-Time",
                        workingDays: {
                          monday: true,
                          tuesday: true,
                          wednesday: true,
                          thursday: true,
                          friday: true,
                          saturday: false,
                          sunday: false,
                        },
                        exemptHours: 0,
                        name: "",
                        email: "",
                      });
                      setIsAddingClinician(true);
                    }}
                    disabled={isLoading}
                  >
                    <Plus className="h-4 w-4 mr-2" /> Add Clinician
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Clinician</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Requirement</TableHead>
                      <TableHead className="text-right">Earned</TableHead>
                      <TableHead className="text-right">
                        Total (Full FY)
                      </TableHead>
                      <TableHead className="text-right">
                        Visits Remaining
                      </TableHead>
                      <TableHead className="text-right">Slots/Wk</TableHead>
                      <TableHead className="text-right">
                        Pace Needed (Wk)
                      </TableHead>
                      <TableHead className="text-right">Last Login</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cliniciansWithStats
                      .filter(({ stats }) => {
                        if (rosterFilter === "onpace")
                          return stats.status === "On Pace";
                        if (rosterFilter === "behind")
                          return (
                            stats.status === "Behind" ||
                            stats.status === "Off-Pace"
                          );
                        if (rosterFilter === "onboarding")
                          return stats.status === "Onboarding";
                        return true; // "all" or null
                      })
                      .map(({ profile, stats }) => (
                        <TableRow
                          key={profile.id}
                          className="cursor-pointer hover:bg-muted/50 transition-colors"
                          onClick={() => navigate(`/clinician/${profile.id}`)}
                        >
                          <TableCell className="font-medium">
                            {profile.name}
                            {profile.autoAdded && (
                              <Badge
                                variant="outline"
                                className="ml-2 text-[10px] py-0 px-1.5 align-middle bg-amber-50 text-amber-700 border-amber-300"
                              >
                                Auto-Added
                              </Badge>
                            )}
                            {profile.email && (
                              <span className="block text-xs text-muted-foreground font-normal">
                                {profile.email}
                              </span>
                            )}
                            <span className="block text-xs text-muted-foreground">
                              {profile.employmentType} (
                              {
                                [
                                  "monday",
                                  "tuesday",
                                  "wednesday",
                                  "thursday",
                                  "friday",
                                  "saturday",
                                  "sunday",
                                ].filter((d) => profile.workingDays?.[d]).length
                              }{" "}
                              days/wk)
                              {(() => {
                                const days = [
                                  "monday",
                                  "tuesday",
                                  "wednesday",
                                  "thursday",
                                  "friday",
                                  "saturday",
                                  "sunday",
                                ];
                                let totalSlots = 0;
                                let hasBiweekly = false;
                                for (const d of days) {
                                  if (profile.workingDays?.[d]) {
                                    const sched = profile.daySchedule?.[d];
                                    const slots = sched?.slots ?? 8;
                                    const biweekly = sched?.biweekly ?? false;
                                    if (biweekly) hasBiweekly = true;
                                    totalSlots += biweekly
                                      ? slots * 0.5
                                      : slots;
                                  }
                                }
                                return (
                                  <>
                                    {totalSlots > 0 && totalSlots !== 8 && (
                                      <span className="ml-1">
                                        · {totalSlots} slots/wk
                                      </span>
                                    )}
                                    {hasBiweekly && (
                                      <span className="ml-1 text-amber-600">
                                        (bi-wkly)
                                      </span>
                                    )}
                                  </>
                                );
                              })()}
                            </span>
                            {profile.exemptHours > 0 && (
                              <span
                                className="block text-xs text-muted-foreground"
                                title={profile.adjustmentNote || ""}
                              >
                                *{profile.exemptHours} hrs/wk release time
                              </span>
                            )}
                          </TableCell>
                          <TableCell>{getStatusBadge(stats.status)}</TableCell>
                          <TableCell className="text-right">
                            {profile.employmentType === "Part-Time"
                              ? "8–16/wk"
                              : stats.effectiveReq}
                          </TableCell>
                          <TableCell className="text-right font-semibold">
                            {stats.totalEarned}
                          </TableCell>
                          <TableCell className="text-right text-muted-foreground">
                            {profile.employmentType === "Part-Time"
                              ? "—"
                              : (stats.totalEarnedFullFY ?? 0)}
                          </TableCell>
                          <TableCell className="text-right">
                            {profile.employmentType === "Part-Time"
                              ? "—"
                              : stats.visitsRemaining}
                          </TableCell>
                          <TableCell className="text-right text-muted-foreground">
                            {stats.weeklySlots ?? "-"}
                          </TableCell>
                          <TableCell className="text-right">
                            {profile.employmentType === "Part-Time"
                              ? (() => {
                                  const fy = getCurrentFiscalYearBounds(
                                    new Date(),
                                  );
                                  const startMonth = fy.startDate.getMonth();
                                  const startYear = fy.startDate.getFullYear();
                                  const normalizeName = (n: string) =>
                                    n
                                      .trim()
                                      .toLowerCase()
                                      .replace(/[^a-z0-9]/g, "");
                                  let totalVisits = 0;
                                  let monthsWorked = 0;
                                  for (const log of logs) {
                                    const matches =
                                      log.clinicianId === profile.id ||
                                      (log.clinicianName &&
                                        normalizeName(log.clinicianName) ===
                                          normalizeName(profile.name));
                                    if (matches) {
                                      const isAfterStart =
                                        log.year > startYear ||
                                        (log.year === startYear &&
                                          log.month >= startMonth);
                                      if (isAfterStart) {
                                        totalVisits += log.show;
                                        monthsWorked++;
                                      }
                                    }
                                  }
                                  const weeksElapsed = Math.max(
                                    1,
                                    monthsWorked * 4.33,
                                  );
                                  return (totalVisits / weeksElapsed).toFixed(
                                    1,
                                  );
                                })()
                              : stats.status === "Onboarding" ||
                                  stats.status === "Requirement Met" ||
                                  stats.status === "Inactive"
                                ? "-"
                                : (stats.visitsPerWeekNeeded || 0).toFixed(1)}
                          </TableCell>

                          <TableCell className="text-right text-xs text-muted-foreground">
                            {profile.lastLogin ? (
                              dateFnsFormat(
                                parseISODate(profile.lastLogin),
                                "MMM d, yyyy",
                              )
                            ) : (
                              <span className="text-muted-foreground/50">
                                Never
                              </span>
                            )}
                          </TableCell>
                          <TableCell
                            className="text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex justify-end gap-2">
                              <Dialog
                                open={managingLogsFor?.id === profile.id}
                                onOpenChange={(open) => {
                                  if (!open) setManagingLogsFor(null);
                                  else setManagingLogsFor(profile);
                                }}
                              >
                                <DialogTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title="Manage Logs"
                                  >
                                    <FileSpreadsheet className="h-4 w-4" />
                                  </Button>
                                </DialogTrigger>
                                <DialogContent className="max-w-3xl">
                                  <DialogHeader>
                                    <DialogTitle>
                                      Manage Visit Logs: {profile.name}
                                    </DialogTitle>
                                  </DialogHeader>
                                  <div className="space-y-6 pt-4">
                                    <form
                                      onSubmit={handleAddLog}
                                      className="grid grid-cols-7 gap-2 items-end bg-muted/50 p-4 rounded-lg"
                                    >
                                      <div className="space-y-2 col-span-2">
                                        <Label>Month / Year</Label>
                                        <div className="flex gap-2">
                                          <select
                                            className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm"
                                            value={newLog.month}
                                            onChange={(e) =>
                                              setNewLog({
                                                ...newLog,
                                                month: parseInt(e.target.value),
                                              })
                                            }
                                          >
                                            {Array.from({ length: 12 }).map(
                                              (_, i) => (
                                                <option key={i} value={i}>
                                                  {new Date(
                                                    2000,
                                                    i,
                                                  ).toLocaleString("default", {
                                                    month: "short",
                                                  })}
                                                </option>
                                              ),
                                            )}
                                          </select>
                                          <Input
                                            type="number"
                                            value={newLog.year}
                                            onChange={(e) =>
                                              setNewLog({
                                                ...newLog,
                                                year: parseInt(e.target.value),
                                              })
                                            }
                                          />
                                        </div>
                                      </div>
                                      <div className="space-y-2">
                                        <Label>Show</Label>
                                        <Input
                                          type="number"
                                          value={newLog.show}
                                          onChange={(e) =>
                                            setNewLog({
                                              ...newLog,
                                              show:
                                                parseInt(e.target.value) || 0,
                                            })
                                          }
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label>No Show</Label>
                                        <Input
                                          type="number"
                                          value={newLog.noShow}
                                          onChange={(e) =>
                                            setNewLog({
                                              ...newLog,
                                              noShow:
                                                parseInt(e.target.value) || 0,
                                            })
                                          }
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label>Cancel</Label>
                                        <Input
                                          type="number"
                                          value={newLog.cancel}
                                          onChange={(e) =>
                                            setNewLog({
                                              ...newLog,
                                              cancel:
                                                parseInt(e.target.value) || 0,
                                            })
                                          }
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label>L-Cancel</Label>
                                        <Input
                                          type="number"
                                          value={newLog.lCancel}
                                          onChange={(e) =>
                                            setNewLog({
                                              ...newLog,
                                              lCancel:
                                                parseInt(e.target.value) || 0,
                                            })
                                          }
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label>C-Cancel</Label>
                                        <Input
                                          type="number"
                                          value={newLog.cCancel}
                                          onChange={(e) =>
                                            setNewLog({
                                              ...newLog,
                                              cCancel:
                                                parseInt(e.target.value) || 0,
                                            })
                                          }
                                        />
                                      </div>
                                      <Button
                                        type="submit"
                                        className="col-span-7 mt-2"
                                      >
                                        Add Log Entry
                                      </Button>
                                    </form>

                                    <div className="border rounded-lg overflow-hidden">
                                      <Table>
                                        <TableHeader>
                                          <TableRow>
                                            <TableHead>Period</TableHead>
                                            <TableHead className="text-right">
                                              Show
                                            </TableHead>
                                            <TableHead className="text-right">
                                              No Show
                                            </TableHead>
                                            <TableHead className="text-right">
                                              Cancel
                                            </TableHead>
                                            <TableHead className="text-right">
                                              L-Cancel
                                            </TableHead>
                                            <TableHead className="text-right">
                                              C-Cancel
                                            </TableHead>
                                            <TableHead></TableHead>
                                          </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                          {logs
                                            .filter(
                                              (l) =>
                                                l.clinicianId === profile.id,
                                            )
                                            .sort(
                                              (a, b) =>
                                                b.year - a.year ||
                                                b.month - a.month,
                                            )
                                            .map((log) => (
                                              <TableRow key={log.id}>
                                                <TableCell className="font-medium">
                                                  {new Date(
                                                    log.year,
                                                    log.month,
                                                  ).toLocaleString("default", {
                                                    month: "short",
                                                    year: "numeric",
                                                  })}
                                                </TableCell>
                                                <TableCell className="text-right">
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
                                                <TableCell className="text-right">
                                                  <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() =>
                                                      removeLog(log.id)
                                                    }
                                                  >
                                                    <Trash2 className="h-4 w-4 text-destructive" />
                                                  </Button>
                                                </TableCell>
                                              </TableRow>
                                            ))}
                                          {logs.filter(
                                            (l) => l.clinicianId === profile.id,
                                          ).length === 0 && (
                                            <TableRow>
                                              <TableCell
                                                colSpan={7}
                                                className="text-center text-muted-foreground py-4"
                                              >
                                                No logs recorded yet.
                                              </TableCell>
                                            </TableRow>
                                          )}
                                        </TableBody>
                                      </Table>
                                    </div>
                                  </div>
                                </DialogContent>
                              </Dialog>

                              <Dialog
                                open={editingClinician?.id === profile.id}
                                onOpenChange={(open) =>
                                  !open && setEditingClinician(null)
                                }
                              >
                                <DialogTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => setEditingClinician(profile)}
                                    title="Edit Profile"
                                  >
                                    <Settings2 className="h-4 w-4" />
                                  </Button>
                                </DialogTrigger>
                                <DialogContent className="max-w-none w-screen h-screen max-h-none rounded-none p-6 overflow-y-auto">
                                  <DialogHeader>
                                    <DialogTitle>
                                      Edit Profile: {profile.name}
                                    </DialogTitle>
                                  </DialogHeader>
                                  {editingClinician && (
                                    <form
                                      onSubmit={handleSaveProfile}
                                      className="space-y-4 pt-4"
                                    >
                                      <div className="flex items-center justify-between border p-3 rounded-md mb-4 bg-muted/30">
                                        <div className="space-y-0.5">
                                          <Label className="text-base">
                                            System Administrator
                                          </Label>
                                          <p className="text-sm text-muted-foreground">
                                            Grant this clinician admin dashboard
                                            access.
                                          </p>
                                        </div>
                                        <Switch
                                          checked={
                                            editingClinician.isAdmin || false
                                          }
                                          onCheckedChange={(checked) =>
                                            setEditingClinician({
                                              ...editingClinician,
                                              isAdmin: checked,
                                            })
                                          }
                                        />
                                      </div>
                                      <div className="flex items-center justify-between border p-3 rounded-md mb-4 bg-muted/30">
                                        <div className="space-y-0.5">
                                          <Label className="text-base">
                                            Active Status
                                          </Label>
                                          <p className="text-sm text-muted-foreground">
                                            Inactive clinicians remain in the
                                            system but stop tracking pace.
                                          </p>
                                        </div>
                                        <Switch
                                          checked={
                                            editingClinician.isActive !== false
                                          }
                                          onCheckedChange={(checked) =>
                                            setEditingClinician({
                                              ...editingClinician,
                                              isActive: checked,
                                            })
                                          }
                                        />
                                      </div>
                                      <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                          <Label htmlFor="editName">Name</Label>
                                          <Input
                                            id="editName"
                                            required
                                            value={editingClinician.name || ""}
                                            onChange={(e) =>
                                              setEditingClinician({
                                                ...editingClinician,
                                                name: e.target.value,
                                              })
                                            }
                                          />
                                        </div>
                                        <div className="space-y-2">
                                          <Label htmlFor="editEmail">
                                            Email Address
                                          </Label>
                                          <Input
                                            id="editEmail"
                                            type="email"
                                            required
                                            value={editingClinician.email || ""}
                                            onChange={(e) =>
                                              setEditingClinician({
                                                ...editingClinician,
                                                email: e.target.value,
                                              })
                                            }
                                          />
                                        </div>
                                      </div>
                                      <div className="space-y-2">
                                        <Label htmlFor="editHireDate">
                                          Hire Date{" "}
                                          <span className="text-muted-foreground font-normal">
                                            (Required only if hired this year)
                                          </span>
                                        </Label>
                                        <Input
                                          id="editHireDate"
                                          type="date"
                                          value={
                                            editingClinician.hireDate &&
                                            !isNaN(
                                              new Date(
                                                editingClinician.hireDate,
                                              ).getTime(),
                                            )
                                              ? new Date(
                                                  editingClinician.hireDate,
                                                )
                                                  .toISOString()
                                                  .split("T")[0]
                                              : ""
                                          }
                                          onChange={(e) =>
                                            setEditingClinician({
                                              ...editingClinician,
                                              hireDate: e.target.value
                                                ? new Date(e.target.value)
                                                : new Date("2000-01-01"),
                                            })
                                          }
                                        />
                                      </div>
                                      <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                          <Label htmlFor="editEmpType">
                                            Employment
                                          </Label>
                                          <select
                                            id="editEmpType"
                                            className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                                            value={
                                              editingClinician.employmentType
                                            }
                                            onChange={(e) =>
                                              setEditingClinician({
                                                ...editingClinician,
                                                employmentType: e.target
                                                  .value as
                                                  "Full-Time" | "Part-Time",
                                              })
                                            }
                                          >
                                            <option value="Full-Time">
                                              Full-Time
                                            </option>
                                            <option value="Part-Time">
                                              Part-Time
                                            </option>
                                          </select>
                                        </div>
                                      </div>
                                      <div className="space-y-2">
                                        <Label>Working Days & Slots</Label>
                                        <p className="text-xs text-muted-foreground mb-2">
                                          Set slots per day and mark bi-weekly
                                          days (every other week).
                                        </p>
                                        <div className="space-y-2">
                                          {[
                                            "monday",
                                            "tuesday",
                                            "wednesday",
                                            "thursday",
                                            "friday",
                                            "saturday",
                                            "sunday",
                                          ].map((day) => {
                                            const isOfficeClosed = !(
                                              settings.officeWorkDays &&
                                              settings.officeWorkDays[day]
                                            );
                                            const isWorking =
                                              editingClinician.workingDays?.[
                                                day
                                              ];
                                            const daySched =
                                              editingClinician.daySchedule?.[
                                                day
                                              ];
                                            return (
                                              <div
                                                key={day}
                                                className={`flex items-center gap-2 p-2 rounded-md border ${isWorking ? "bg-primary/5" : "bg-muted/30"}`}
                                              >
                                                <Button
                                                  type="button"
                                                  variant={
                                                    isWorking
                                                      ? "default"
                                                      : "outline"
                                                  }
                                                  size="sm"
                                                  disabled={isOfficeClosed}
                                                  onClick={() =>
                                                    setEditingClinician({
                                                      ...editingClinician,
                                                      workingDays: {
                                                        ...(editingClinician.workingDays ||
                                                          {}),
                                                        [day]: !isWorking,
                                                      },
                                                    })
                                                  }
                                                  className="capitalize w-20 shrink-0"
                                                  title={
                                                    isOfficeClosed
                                                      ? "Office is closed on this day"
                                                      : ""
                                                  }
                                                >
                                                  {day.slice(0, 3)}
                                                </Button>
                                                {isWorking && (
                                                  <>
                                                    <Input
                                                      type="number"
                                                      min={1}
                                                      max={20}
                                                      className="w-16 h-8 text-center"
                                                      value={
                                                        daySched?.slots ?? 8
                                                      }
                                                      onChange={(e) => {
                                                        const slots =
                                                          parseInt(
                                                            e.target.value,
                                                          ) || 8;
                                                        setEditingClinician({
                                                          ...editingClinician,
                                                          daySchedule: {
                                                            ...(editingClinician.daySchedule ||
                                                              {}),
                                                            [day]: {
                                                              slots,
                                                              biweekly:
                                                                daySched?.biweekly ??
                                                                false,
                                                              availability:
                                                                daySched?.availability,
                                                            },
                                                          },
                                                        });
                                                      }}
                                                    />
                                                    <span className="text-xs text-muted-foreground">
                                                      slots
                                                    </span>
                                                    <label className="flex items-center gap-1.5 ml-auto text-xs cursor-pointer">
                                                      <input
                                                        type="checkbox"
                                                        checked={
                                                          daySched?.biweekly ??
                                                          false
                                                        }
                                                        onChange={(e) => {
                                                          setEditingClinician({
                                                            ...editingClinician,
                                                            daySchedule: {
                                                              ...(editingClinician.daySchedule ||
                                                                {}),
                                                              [day]: {
                                                                slots:
                                                                  daySched?.slots ??
                                                                  8,
                                                                biweekly:
                                                                  e.target
                                                                    .checked,
                                                                availability:
                                                                  daySched?.availability,
                                                              },
                                                            },
                                                          });
                                                        }}
                                                        className="rounded"
                                                      />
                                                      Bi-weekly
                                                    </label>
                                                  </>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                      <div className="space-y-2">
                                        <Label>
                                          Hourly Availability (9 AM – 8 PM)
                                        </Label>
                                        <p className="text-xs text-muted-foreground mb-2">
                                          Click each slot to cycle: Appointment
                                          → Break → Off → Blocked. Use "All" to
                                          set a day to appointments, "Off" to
                                          set all off.
                                        </p>
                                        <DailyAvailabilityEditor
                                          daySchedule={
                                            editingClinician.daySchedule
                                          }
                                          onChange={(schedule) =>
                                            setEditingClinician({
                                              ...editingClinician,
                                              daySchedule: schedule,
                                            })
                                          }
                                          workingDays={
                                            editingClinician.workingDays
                                          }
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label htmlFor="editExempt">
                                          Weekly Release Time (Hours)
                                        </Label>
                                        <Input
                                          id="editExempt"
                                          type="number"
                                          value={editingClinician.exemptHours}
                                          onChange={(e) =>
                                            setEditingClinician({
                                              ...editingClinician,
                                              exemptHours:
                                                parseInt(e.target.value) || 0,
                                            })
                                          }
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label htmlFor="note">
                                          Adjustment Note
                                        </Label>
                                        <Textarea
                                          id="note"
                                          value={
                                            editingClinician.adjustmentNote ||
                                            ""
                                          }
                                          onChange={(e) =>
                                            setEditingClinician({
                                              ...editingClinician,
                                              adjustmentNote: e.target.value,
                                            })
                                          }
                                          placeholder="E.g., Reduced for supervisory duties"
                                        />
                                      </div>
                                      <DialogFooter>
                                        <Button type="submit">
                                          Save Changes
                                        </Button>
                                      </DialogFooter>
                                    </form>
                                  )}
                                </DialogContent>
                              </Dialog>
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Preview Clinician View"
                                onClick={() => {
                                  setLoginAsClinicianId(profile.id);
                                  navigate("/");
                                }}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title="Delete Clinician"
                                  >
                                    <Trash2 className="h-4 w-4 text-destructive" />
                                  </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-48 p-3">
                                  <p className="text-sm font-medium mb-3">
                                    Delete {profile.name}?
                                  </p>
                                  <div className="flex justify-end gap-2">
                                    <Button
                                      variant="destructive"
                                      size="sm"
                                      onClick={() =>
                                        handleDeleteClinician(profile.id)
                                      }
                                    >
                                      Confirm
                                    </Button>
                                  </div>
                                </PopoverContent>
                              </Popover>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
          {rosterFilter === "timeoff" && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div className="flex items-center gap-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setRosterFilter(null)}
                  >
                    <ArrowLeft className="h-4 w-4 mr-1" /> Back
                  </Button>
                  <div>
                    <CardTitle>Time-off Requests</CardTitle>
                    <CardDescription>
                      Review and manage time-off requests submitted by
                      clinicians.
                    </CardDescription>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => loadData(false, true)}
                  disabled={isLoading}
                >
                  <RefreshCw
                    className={`h-4 w-4 mr-2 ${isLoading ? "animate-spin" : ""}`}
                  />{" "}
                  Refresh
                </Button>
              </CardHeader>
              <CardContent>
                {timeOffRequests.length === 0 ? (
                  <p className="text-muted-foreground text-sm text-center py-8">
                    No time-off requests submitted yet.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Clinician</TableHead>
                        <TableHead>Dates Requested</TableHead>
                        <TableHead>Source</TableHead>
                        <TableHead>Reason</TableHead>
                        <TableHead>Submitted</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {timeOffRequests
                        .sort(
                          (a, b) =>
                            new Date(b.submittedDate).getTime() -
                            new Date(a.submittedDate).getTime(),
                        )
                        .map((req) => (
                          <TableRow key={req.id}>
                            <TableCell className="font-medium">
                              {req.clinicianName}
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-wrap gap-1">
                                {req.dates.map((d) => (
                                  <Badge
                                    key={d.date}
                                    variant="outline"
                                    className="text-xs"
                                  >
                                    {dateFnsFormat(
                                      parseISODate(d.date),
                                      "MMM d, yyyy",
                                    )}
                                    {d.type === "half" && " (½)"}
                                  </Badge>
                                ))}
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge variant="secondary" className="text-xs">
                                {req.source}
                              </Badge>
                            </TableCell>
                            <TableCell
                              className="text-sm text-muted-foreground max-w-[200px] truncate"
                              title={req.reason}
                            >
                              {req.reason || "—"}
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {req.submittedDate
                                ? dateFnsFormat(
                                    parseISODate(req.submittedDate),
                                    "MMM d, yyyy",
                                  )
                                : "—"}
                            </TableCell>
                            <TableCell>
                              {req.status === "Pending" && (
                                <Badge
                                  variant="outline"
                                  className="bg-amber-50 text-amber-700 border-amber-300"
                                >
                                  Pending
                                </Badge>
                              )}
                              {req.status === "Approved" && (
                                <Badge className="bg-green-500 text-white">
                                  Approved
                                </Badge>
                              )}
                              {req.status === "Denied" && (
                                <Badge variant="destructive">Denied</Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              {req.status === "Pending" && (
                                <div className="flex justify-end gap-2">
                                  <Button
                                    size="sm"
                                    variant="default"
                                    className="h-8 bg-green-600 hover:bg-green-700"
                                    onClick={async () => {
                                      const updated = {
                                        ...req,
                                        status: "Approved" as const,
                                        reviewedBy: "Admin",
                                        reviewedDate: new Date().toISOString(),
                                      };
                                      await saveTimeOffRequestAsync(updated);
                                      setTimeOffRequests((prev) =>
                                        prev.map((r) =>
                                          r.id === req.id ? updated : r,
                                        ),
                                      );
                                      const { toast } = await import("sonner");
                                      toast.success("Request approved", {
                                        description: `${req.clinicianName}'s time-off request approved`,
                                      });
                                    }}
                                  >
                                    Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    className="h-8"
                                    onClick={async () => {
                                      const updated = {
                                        ...req,
                                        status: "Denied" as const,
                                        reviewedBy: "Admin",
                                        reviewedDate: new Date().toISOString(),
                                      };
                                      await saveTimeOffRequestAsync(updated);
                                      setTimeOffRequests((prev) =>
                                        prev.map((r) =>
                                          r.id === req.id ? updated : r,
                                        ),
                                      );
                                      const { toast } = await import("sonner");
                                      toast.success("Request denied", {
                                        description: `${req.clinicianName}'s time-off request denied`,
                                      });
                                    }}
                                  >
                                    Deny
                                  </Button>
                                </div>
                              )}
                              {req.status !== "Pending" && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-8 text-xs"
                                  onClick={async () => {
                                    await deleteTimeOffRequestAsync(req.id);
                                    setTimeOffRequests((prev) =>
                                      prev.filter((r) => r.id !== req.id),
                                    );
                                  }}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="documents" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Upload Attendance Reports</CardTitle>
                <CardDescription>
                  Manage and sync imported monthly visit logs.
                </CardDescription>
              </div>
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
                              onChange={(e) =>
                                setUploadCustomEnd(e.target.value)
                              }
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
                            If Excel saved columns as "######" or truncated
                            names because they weren't autosized, the system
                            will automatically use the month/year selected above
                            and fuzzily match the clinician names!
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
        </TabsContent>

        <Dialog
          open={managingDoc !== null}
          onOpenChange={(open) => !open && setManagingDoc(null)}
        >
          <DialogContent className="max-w-5xl max-h-[90vh] overflow-hidden flex flex-col">
            <DialogHeader>
              <DialogTitle>
                Manage Document: {managingDoc?.filename}
              </DialogTitle>
            </DialogHeader>
            {managingDoc && (
              <div className="flex-1 overflow-hidden flex flex-col pt-4">
                <div className="border rounded-lg overflow-hidden flex-1 overflow-y-auto">
                  <Table>
                    <TableHeader className="sticky top-0 bg-background z-10">
                      <TableRow>
                        <TableHead>Clinician</TableHead>
                        <TableHead className="text-right w-24">Show</TableHead>
                        <TableHead className="text-right w-24">
                          No Show
                        </TableHead>
                        <TableHead className="text-right w-24">
                          Cancel
                        </TableHead>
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
                          className={
                            !row.clinicianId ? "bg-destructive/10" : ""
                          }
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
                                  onClick={() => {
                                    setNewClinician({
                                      employmentType: "Full-Time",
                                      workingDays: {
                                        monday: true,
                                        tuesday: true,
                                        wednesday: true,
                                        thursday: true,
                                        friday: true,
                                        saturday: false,
                                        sunday: false,
                                      },
                                      exemptHours: 0,
                                      name: row.clinicianName,
                                    });
                                    setIsAddingClinician(true);
                                  }}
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
                              onClick={() => {
                                setManagingDoc((prev) => {
                                  if (!prev) return prev;
                                  return {
                                    ...prev,
                                    data: prev.data.filter(
                                      (_, idx) => idx !== i,
                                    ),
                                  };
                                });
                              }}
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

        <TabsContent value="settings" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarCheck className="h-5 w-5" /> Time-Off Requests
              </CardTitle>
              <CardDescription>
                Control whether clinicians can submit time-off requests from
                their scorecard.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between max-w-md">
                <div>
                  <Label className="text-base">Enable for Clinicians</Label>
                  <p className="text-sm text-muted-foreground mt-1">
                    When off, clinicians won't see the time-off request section.
                    Admins always have access.
                  </p>
                </div>
                <Button
                  variant={
                    settings.timeOffEnabled !== false ? "default" : "outline"
                  }
                  size="sm"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      timeOffEnabled: settings.timeOffEnabled === false,
                    })
                  }
                  className="w-24"
                >
                  {settings.timeOffEnabled !== false ? "Enabled" : "Disabled"}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5" /> Yearly Requirements
              </CardTitle>
              <CardDescription>
                Set the standard yearly requirements for full-time and part-time
                clinicians.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col md:flex-row items-end gap-4 max-w-2xl">
                <div className="space-y-2 flex-1">
                  <Label htmlFor="globalReq">Full-Time Requirement</Label>
                  <Input
                    id="globalReq"
                    type="number"
                    value={settings.standardRequirement}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        standardRequirement: parseInt(e.target.value) || 0,
                      })
                    }
                  />
                </div>
                <div className="space-y-2 flex-1">
                  <Label htmlFor="partTimeReq">Part-Time Requirement</Label>
                  <Input
                    id="partTimeReq"
                    type="number"
                    value={settings.partTimeRequirement}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        partTimeRequirement: parseInt(e.target.value) || 0,
                      })
                    }
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Calendar className="h-5 w-5" /> Work Days
                </CardTitle>
                <CardDescription>
                  Select the standard days the office is open.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {Object.entries(
                  settings.officeWorkDays || defaultSettings.officeWorkDays,
                ).map(([day, isOpen]) => (
                  <div key={day} className="flex items-center justify-between">
                    <Label className="capitalize">{day}</Label>
                    <Button
                      variant={isOpen ? "default" : "outline"}
                      size="sm"
                      onClick={() =>
                        setSettings({
                          ...settings,
                          officeWorkDays: {
                            ...settings.officeWorkDays,
                            [day]: !isOpen,
                          },
                        })
                      }
                      className="w-24"
                    >
                      {isOpen ? "Open" : "Closed"}
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="h-5 w-5" /> Holidays & Closures
                </CardTitle>
                <CardDescription>
                  Add specific dates when the office is closed.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex gap-2 items-end">
                  <div className="space-y-2 flex-1">
                    <Label>Date</Label>
                    <Input
                      type="date"
                      value={newHoliday.date}
                      onChange={(e) =>
                        setNewHoliday({ ...newHoliday, date: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2 flex-1">
                    <Label>Name</Label>
                    <Input
                      placeholder="e.g. Thanksgiving"
                      value={newHoliday.name}
                      onChange={(e) =>
                        setNewHoliday({ ...newHoliday, name: e.target.value })
                      }
                    />
                  </div>
                  <Button
                    onClick={handleAddHoliday}
                    disabled={!newHoliday.date || !newHoliday.name}
                  >
                    Add
                  </Button>
                </div>

                <div className="space-y-2">
                  {(settings.holidays || []).length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">
                      No holidays added yet.
                    </p>
                  ) : (
                    (settings.holidays || []).map((holiday, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between p-3 border rounded-md"
                      >
                        <div>
                          <p className="font-medium text-sm">{holiday.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {new Date(holiday.date).toLocaleDateString()}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => removeHoliday(i)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="md:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Settings2 className="h-5 w-5" /> System Administrators
                </CardTitle>
                <CardDescription>
                  Add email addresses of non-clinical staff who should have
                  admin access.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex gap-2 items-end max-w-2xl">
                  <div className="space-y-2 flex-1">
                    <Label>Name</Label>
                    <Input
                      placeholder="Admin Name"
                      value={newAdmin.name}
                      onChange={(e) =>
                        setNewAdmin({ ...newAdmin, name: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2 flex-1">
                    <Label>Email Address</Label>
                    <Input
                      type="email"
                      placeholder="admin@cactscounseling.com"
                      value={newAdmin.email}
                      onChange={(e) =>
                        setNewAdmin({ ...newAdmin, email: e.target.value })
                      }
                    />
                  </div>
                  <Button
                    onClick={handleAddAdmin}
                    disabled={!newAdmin.name || !newAdmin.email}
                  >
                    Add Admin
                  </Button>
                </div>

                <div className="space-y-2 max-w-2xl">
                  {!settings.admins || settings.admins.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-4">
                      No additional admins configured.
                    </p>
                  ) : (
                    (settings.admins || []).map((admin, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between p-3 border rounded-md"
                      >
                        <div>
                          <p className="font-medium text-sm">{admin.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {admin.email}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => removeAdmin(admin.email)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5" /> Manual Short Visits
              </CardTitle>
              <CardDescription>
                Add short visits that weren't captured by the Weekly Wrap-Up
                app. These are merged into each clinician's scorecard
                automatically.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <ManualShortVisitsEditor
                clinicians={clinicians}
                manualShortVisitDetails={settings.manualShortVisitDetails || []}
                onChanged={async () => {
                  const s = await loadSettingsAsync(true);
                  setSettings(s);
                  invalidateShortVisitsCache();
                }}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      <Dialog open={isAddingClinician} onOpenChange={setIsAddingClinician}>
        <DialogContent className="z-[100] max-w-none w-screen h-screen max-h-none rounded-none p-6 overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add New Clinician</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddClinician} className="space-y-4 pt-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="newName">Name</Label>
                <Input
                  id="newName"
                  required
                  value={newClinician.name || ""}
                  onChange={(e) =>
                    setNewClinician({ ...newClinician, name: e.target.value })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="newEmail">Email Address</Label>
                <Input
                  id="newEmail"
                  type="email"
                  required
                  value={newClinician.email || ""}
                  onChange={(e) =>
                    setNewClinician({ ...newClinician, email: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="flex items-center justify-between border p-3 rounded-md mb-4 bg-muted/30">
              <div className="space-y-0.5">
                <Label className="text-base">System Administrator</Label>
                <p className="text-sm text-muted-foreground">
                  Grant this clinician admin dashboard access.
                </p>
              </div>
              <Switch
                checked={newClinician.isAdmin || false}
                onCheckedChange={(checked) =>
                  setNewClinician({ ...newClinician, isAdmin: checked })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="newHireDate">
                Hire Date{" "}
                <span className="text-muted-foreground font-normal">
                  (Required only if hired this year)
                </span>
              </Label>
              <Input
                id="newHireDate"
                type="date"
                value={
                  newClinician.hireDate &&
                  !isNaN(new Date(newClinician.hireDate).getTime())
                    ? new Date(newClinician.hireDate)
                        .toISOString()
                        .split("T")[0]
                    : ""
                }
                onChange={(e) =>
                  setNewClinician({
                    ...newClinician,
                    hireDate: e.target.value
                      ? new Date(e.target.value)
                      : undefined,
                  })
                }
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="newEmpType">Employment</Label>
                <select
                  id="newEmpType"
                  className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  value={newClinician.employmentType}
                  onChange={(e) =>
                    setNewClinician({
                      ...newClinician,
                      employmentType: e.target.value as
                        "Full-Time" | "Part-Time",
                    })
                  }
                >
                  <option value="Full-Time">Full-Time</option>
                  <option value="Part-Time">Part-Time</option>
                </select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Working Days & Slots</Label>
              <p className="text-xs text-muted-foreground mb-2">
                Set slots per day and mark bi-weekly days (every other week).
              </p>
              <div className="space-y-2">
                {[
                  "monday",
                  "tuesday",
                  "wednesday",
                  "thursday",
                  "friday",
                  "saturday",
                  "sunday",
                ].map((day) => {
                  const isOfficeClosed = !(
                    settings.officeWorkDays && settings.officeWorkDays[day]
                  );
                  const isWorking = newClinician.workingDays?.[day];
                  const daySched = newClinician.daySchedule?.[day];
                  return (
                    <div
                      key={day}
                      className={`flex items-center gap-2 p-2 rounded-md border ${isWorking ? "bg-primary/5" : "bg-muted/30"}`}
                    >
                      <Button
                        type="button"
                        variant={isWorking ? "default" : "outline"}
                        size="sm"
                        disabled={isOfficeClosed}
                        onClick={() =>
                          setNewClinician({
                            ...newClinician,
                            workingDays: {
                              ...newClinician.workingDays,
                              [day]: !isWorking,
                            } as Record<string, boolean>,
                          })
                        }
                        className="capitalize w-20 shrink-0"
                        title={
                          isOfficeClosed ? "Office is closed on this day" : ""
                        }
                      >
                        {day.slice(0, 3)}
                      </Button>
                      {isWorking && (
                        <>
                          <Input
                            type="number"
                            min={1}
                            max={20}
                            className="w-16 h-8 text-center"
                            value={daySched?.slots ?? 8}
                            onChange={(e) => {
                              const slots = parseInt(e.target.value) || 8;
                              setNewClinician({
                                ...newClinician,
                                daySchedule: {
                                  ...(newClinician.daySchedule || {}),
                                  [day]: {
                                    slots,
                                    biweekly: daySched?.biweekly ?? false,
                                    availability: daySched?.availability,
                                  },
                                },
                              });
                            }}
                          />
                          <span className="text-xs text-muted-foreground">
                            slots
                          </span>
                          <label className="flex items-center gap-1.5 ml-auto text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={daySched?.biweekly ?? false}
                              onChange={(e) => {
                                setNewClinician({
                                  ...newClinician,
                                  daySchedule: {
                                    ...(newClinician.daySchedule || {}),
                                    [day]: {
                                      slots: daySched?.slots ?? 8,
                                      biweekly: e.target.checked,
                                      availability: daySched?.availability,
                                    },
                                  },
                                });
                              }}
                              className="rounded"
                            />
                            Bi-weekly
                          </label>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="space-y-2">
              <Label>Hourly Availability (9 AM – 8 PM)</Label>
              <p className="text-xs text-muted-foreground mb-2">
                Click each slot to cycle: Appointment → Break → Off → Blocked.
              </p>
              <DailyAvailabilityEditor
                daySchedule={
                  newClinician.daySchedule as
                    Record<string, DaySchedule> | undefined
                }
                onChange={(schedule) =>
                  setNewClinician({ ...newClinician, daySchedule: schedule })
                }
                workingDays={newClinician.workingDays}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="newExempt">Weekly Release Time (Hours)</Label>
              <Input
                id="newExempt"
                type="number"
                value={newClinician.exemptHours || 0}
                onChange={(e) =>
                  setNewClinician({
                    ...newClinician,
                    exemptHours: parseInt(e.target.value) || 0,
                  })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="newNote">Adjustment Note</Label>
              <Textarea
                id="newNote"
                value={newClinician.adjustmentNote || ""}
                onChange={(e) =>
                  setNewClinician({
                    ...newClinician,
                    adjustmentNote: e.target.value,
                  })
                }
                placeholder="E.g., Reduced for supervisory duties"
              />
            </div>
            <DialogFooter>
              <Button type="submit">Add Clinician</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
