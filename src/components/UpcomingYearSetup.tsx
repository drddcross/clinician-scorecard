// Upcoming Year Setup — lets admins pre-configure the numbers for an upcoming
// fiscal year (calendar year). These overrides automatically take effect on
// January 1 of the selected year, and the previous year's available PTO
// balance carries over automatically (live calculation, no snapshot).
import { useState, useEffect } from "react";
import {
  YearlySettings,
  YearlySettingsMap,
  loadYearlySettingsAsync,
  saveYearlySettingsAsync,
  DEFAULT_PTO_ACCRUAL_RATE,
  DEFAULT_BORROWING_FLOOR,
  DEFAULT_BORROWING_CAP,
} from "@/lib/yearSettings";
import type { GlobalSettings } from "@/lib/calculations";
import { defaultSettings } from "@/lib/calculations";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Calendar,
  TrendingUp,
  Building2,
  Settings2,
  CalendarCheck,
  Sparkles,
  Trash2,
} from "lucide-react";

interface Props {
  baseSettings: GlobalSettings;
}

const DAY_KEYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

export function UpcomingYearSetup({ baseSettings }: Props) {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear + 1);
  const [yearlyMap, setYearlyMap] = useState<YearlySettingsMap>({});
  const [newHoliday, setNewHoliday] = useState({ date: "", name: "" });
  const [newAdmin, setNewAdmin] = useState({ name: "", email: "" });

  useEffect(() => {
    loadYearlySettingsAsync()
      .then(setYearlyMap)
      .catch(() => {});
  }, []);

  const stored: YearlySettings = yearlyMap[selectedYear] || {};

  // Resolved values: override if set, else fall back to the base (current) settings.
  const standardRequirement =
    stored.standardRequirement ?? baseSettings.standardRequirement;
  const partTimeRequirement =
    stored.partTimeRequirement ?? baseSettings.partTimeRequirement;
  const officeWorkDays =
    stored.officeWorkDays ??
    baseSettings.officeWorkDays ??
    defaultSettings.officeWorkDays;
  const holidays = stored.holidays ?? baseSettings.holidays ?? [];
  const admins = stored.admins ?? baseSettings.admins ?? [];
  const adminEmails = stored.adminEmails ?? baseSettings.adminEmails ?? [];
  const timeOffEnabled =
    stored.timeOffEnabled === false
      ? false
      : (stored.timeOffEnabled ?? baseSettings.timeOffEnabled ?? true) !==
        false;
  const ptoAccrualRate = stored.ptoAccrualRate ?? DEFAULT_PTO_ACCRUAL_RATE;
  const borrowingFloor = stored.borrowingFloor ?? DEFAULT_BORROWING_FLOOR;
  const borrowingCap = stored.borrowingCap ?? DEFAULT_BORROWING_CAP;
  const transitionCurveHours = stored.transitionCurveHours ?? 0;
  const showCurveCard = stored.showCurveCard === true;

  const yearOptions = [
    currentYear,
    currentYear + 1,
    currentYear + 2,
    currentYear + 3,
  ];

  const update = (patch: Partial<YearlySettings>) => {
    const next: YearlySettingsMap = { ...yearlyMap };
    next[selectedYear] = { ...next[selectedYear], ...patch };
    setYearlyMap(next);
    saveYearlySettingsAsync(next).catch(() => {});
  };

  const isUpcoming = selectedYear > currentYear;

  const addHoliday = () => {
    if (!newHoliday.date || !newHoliday.name) return;
    if (holidays.some((h) => h.date === newHoliday.date)) return;
    update({
      holidays: [...holidays, { ...newHoliday }].sort((a, b) =>
        a.date.localeCompare(b.date),
      ),
    });
    setNewHoliday({ date: "", name: "" });
  };

  const removeHoliday = (date: string) => {
    update({ holidays: holidays.filter((h) => h.date !== date) });
  };

  const addAdmin = () => {
    if (!newAdmin.name || !newAdmin.email) return;
    if (admins.some((a) => a.email === newAdmin.email)) return;
    update({
      admins: [...admins, { ...newAdmin }],
      adminEmails: [...adminEmails, newAdmin.email],
    });
    setNewAdmin({ name: "", email: "" });
  };

  const removeAdmin = (email: string) => {
    update({
      admins: admins.filter((a) => a.email !== email),
      adminEmails: adminEmails.filter((e) => e !== email),
    });
  };

  return (
    <Card className="border-primary/30">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" /> Year Transition Setup
        </CardTitle>
        <CardDescription>
          Pre-configure the numbers for an upcoming fiscal year. These settings
          automatically take effect on January 1 of the selected year, and the
          previous year's available PTO balance carries over automatically.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Year selector */}
        <div className="flex flex-wrap items-center gap-2">
          <Label className="text-sm font-semibold">Fiscal Year:</Label>
          <div className="flex flex-wrap gap-2">
            {yearOptions.map((y) => (
              <Button
                key={y}
                size="sm"
                variant={selectedYear === y ? "default" : "outline"}
                onClick={() => setSelectedYear(y)}
              >
                {y}
                {y === currentYear && (
                  <span className="ml-1.5 text-[10px] opacity-70">
                    (current)
                  </span>
                )}
              </Button>
            ))}
          </div>
          {isUpcoming && (
            <Badge
              variant="outline"
              className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30"
            >
              Takes effect Jan 1, {selectedYear}
            </Badge>
          )}
        </div>

        {/* Requirements */}
        <div className="rounded-xl border border-border p-4 space-y-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-semibold">Yearly Requirements</span>
          </div>
          <div className="flex flex-col md:flex-row items-end gap-4">
            <div className="space-y-2 flex-1">
              <Label>Full-Time Requirement</Label>
              <Input
                type="number"
                value={standardRequirement}
                onChange={(e) =>
                  update({
                    standardRequirement: parseInt(e.target.value) || 0,
                  })
                }
              />
            </div>
            <div className="space-y-2 flex-1">
              <Label>Part-Time Requirement</Label>
              <Input
                type="number"
                value={partTimeRequirement}
                onChange={(e) =>
                  update({
                    partTimeRequirement: parseInt(e.target.value) || 0,
                  })
                }
              />
            </div>
          </div>
        </div>

        {/* PTO Rules */}
        <div className="rounded-xl border border-border p-4 space-y-4">
          <div className="flex items-center gap-2">
            <CalendarCheck className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-semibold">PTO Accrual Rules</span>
          </div>
          <div className="flex flex-col md:flex-row items-end gap-4">
            <div className="space-y-2 flex-1">
              <Label>Accrual Rate (clinical hrs per 1 PTO hr)</Label>
              <Input
                type="number"
                value={ptoAccrualRate}
                onChange={(e) =>
                  update({
                    ptoAccrualRate: parseInt(e.target.value) || 10,
                  })
                }
              />
              <p className="text-xs text-muted-foreground">
                Currently 1 PTO hr per 10 clinical hrs worked.
              </p>
            </div>
            <div className="space-y-2 flex-1">
              <Label>Borrowing Floor (hrs)</Label>
              <Input
                type="number"
                value={borrowingFloor}
                onChange={(e) =>
                  update({
                    borrowingFloor: parseInt(e.target.value) || -40,
                  })
                }
              />
            </div>
            <div className="space-y-2 flex-1">
              <Label>Borrowing Cap (hrs)</Label>
              <Input
                type="number"
                value={borrowingCap}
                onChange={(e) =>
                  update({
                    borrowingCap: parseInt(e.target.value) || 120,
                  })
                }
              />
            </div>
          </div>
          <div className="flex items-center justify-between max-w-md pt-1">
            <div>
              <Label className="text-sm">Enable Time-Off Requests</Label>
              <p className="text-xs text-muted-foreground mt-0.5">
                For clinicians in this year.
              </p>
            </div>
            <Button
              variant={timeOffEnabled !== false ? "default" : "outline"}
              size="sm"
              onClick={() =>
                update({ timeOffEnabled: timeOffEnabled === false })
              }
              className="w-24"
            >
              {timeOffEnabled !== false ? "Enabled" : "Disabled"}
            </Button>
          </div>
        </div>

        {/* Transition-Year Curve */}
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold">
              Transition-Year Curve
            </span>
            {transitionCurveHours > 0 && (
              <Badge
                variant="outline"
                className="bg-primary/10 text-primary border-primary/30 text-xs"
              >
                {transitionCurveHours} hrs applied
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Relieves negative PTO balances for all full-time clinicians during
            the transition to this fiscal year. Each clinician's natural
            negative balance is reduced by the curve amount, but no one is
            pushed above 0 — a negative balance can only be clipped to zero,
            never turned into a surplus. Part-time clinicians are unaffected.
          </p>
          <div className="flex flex-col md:flex-row items-end gap-4">
            <div className="space-y-2 flex-1">
              <Label>Curve Hours (relief for negative balances)</Label>
              <Input
                type="number"
                value={transitionCurveHours}
                onChange={(e) =>
                  update({
                    transitionCurveHours:
                      parseFloat(e.target.value) || 0,
                  })
                }
              />
              <p className="text-xs text-muted-foreground">
                Enter 0 to disable the curve for {selectedYear}.
              </p>
            </div>
            <div className="flex items-center justify-between gap-4 md:w-64">
              <div>
                <Label className="text-sm">Show Curve Card</Label>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Display a Curve card on scorecards.
                </p>
              </div>
              <Button
                variant={showCurveCard ? "default" : "outline"}
                size="sm"
                onClick={() => update({ showCurveCard: !showCurveCard })}
                className="w-24"
              >
                {showCurveCard ? "Shown" : "Hidden"}
              </Button>
            </div>
          </div>
        </div>

        {/* Work Days + Holidays */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-border p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-semibold">Office Work Days</span>
            </div>
            {DAY_KEYS.map((day) => {
              const isOpen = officeWorkDays[day] !== false;
              return (
                <div key={day} className="flex items-center justify-between">
                  <Label className="capitalize">{day}</Label>
                  <Button
                    variant={isOpen ? "default" : "outline"}
                    size="sm"
                    onClick={() =>
                      update({
                        officeWorkDays: { ...officeWorkDays, [day]: !isOpen },
                      })
                    }
                    className="w-24"
                  >
                    {isOpen ? "Open" : "Closed"}
                  </Button>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-border p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-semibold">Holidays & Closures</span>
            </div>
            <div className="flex gap-2 items-end">
              <div className="space-y-2 flex-1">
                <Label className="text-xs">Date</Label>
                <Input
                  type="date"
                  value={newHoliday.date}
                  onChange={(e) =>
                    setNewHoliday({ ...newHoliday, date: e.target.value })
                  }
                />
              </div>
              <div className="space-y-2 flex-1">
                <Label className="text-xs">Name</Label>
                <Input
                  placeholder="e.g. Thanksgiving"
                  value={newHoliday.name}
                  onChange={(e) =>
                    setNewHoliday({ ...newHoliday, name: e.target.value })
                  }
                />
              </div>
              <Button
                size="sm"
                onClick={addHoliday}
                disabled={!newHoliday.date || !newHoliday.name}
              >
                Add
              </Button>
            </div>
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {holidays.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-3">
                  No holidays set for {selectedYear}.
                </p>
              ) : (
                holidays.map((h) => (
                  <div
                    key={h.date}
                    className="flex items-center justify-between p-2 border rounded-md"
                  >
                    <div>
                      <p className="font-medium text-sm">{h.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(h.date).toLocaleDateString()}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => removeHoliday(h.date)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Admins */}
        <div className="rounded-xl border border-border p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-semibold">
              System Administrators ({selectedYear})
            </span>
          </div>
          <div className="flex gap-2 items-end max-w-2xl">
            <div className="space-y-2 flex-1">
              <Label className="text-xs">Name</Label>
              <Input
                placeholder="Admin Name"
                value={newAdmin.name}
                onChange={(e) =>
                  setNewAdmin({ ...newAdmin, name: e.target.value })
                }
              />
            </div>
            <div className="space-y-2 flex-1">
              <Label className="text-xs">Email</Label>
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
              size="sm"
              onClick={addAdmin}
              disabled={!newAdmin.name || !newAdmin.email}
            >
              Add Admin
            </Button>
          </div>
          <div className="space-y-2 max-w-2xl">
            {admins.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">
                No admins configured for {selectedYear} (will inherit current
                admins).
              </p>
            ) : (
              admins.map((a) => (
                <div
                  key={a.email}
                  className="flex items-center justify-between p-2 border rounded-md"
                >
                  <div>
                    <p className="font-medium text-sm">{a.name}</p>
                    <p className="text-xs text-muted-foreground">{a.email}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => removeAdmin(a.email)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>

        <p className="text-xs text-muted-foreground italic">
          Carryover note: full-time clinicians' available PTO balance from{" "}
          {selectedYear - 1} is carried into {selectedYear} automatically (live
          calculation from prior-year data). Part-time clinicians start fresh
          each year.
        </p>
      </CardContent>
    </Card>
  );
}
